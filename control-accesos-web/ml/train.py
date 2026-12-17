"""Synthetic-only, source-disjoint QR quality experiment. No access credentials."""
import os
os.environ.setdefault('TF_CPP_MIN_LOG_LEVEL', '2')
os.environ.setdefault('TF_ENABLE_ONEDNN_OPTS', '0')
os.environ.setdefault('TF_DETERMINISTIC_OPS', '1')
import argparse
import hashlib
import json
from pathlib import Path
import numpy as np
from PIL import Image, ImageEnhance, ImageFilter
import qrcode
import tensorflow as tf
import tf2onnx
import onnxruntime as ort

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / 'ml/data'
ART = ROOT / 'ml/artifacts'
PUBLIC = ROOT / 'public/quality'
SEED = 20261112
SIZE = 64

def preprocess(image):
    # Explicit nearest-neighbour indices, RGB mean: identical JS arithmetic.
    rgb = np.asarray(image.convert('RGB'))
    h, w, _ = rgb.shape
    side = min(h, w)
    x0, y0 = (w-side)//2, (h-side)//2
    indices = np.floor(np.arange(SIZE)*side/SIZE).astype(int)
    pixels = rgb[y0+indices[:, None], x0+indices[None, :], :].astype(np.float32)
    return (pixels.sum(axis=-1) / np.float32(765)).reshape(SIZE, SIZE, 1)

def generate():
    DATA.mkdir(parents=True, exist_ok=True)
    # Assign ALL source IDs before generating a single augmentation.
    sources = np.random.default_rng(SEED).permutation(120).tolist()
    splits = {'train':sources[:72], 'validation':sources[72:96], 'test':sources[96:]}
    groups=[set(ids) for ids in splits.values()]
    assert sum(map(len,groups))==len(set.union(*groups))==120
    manifest = []
    for split, ids in splits.items():
        for source in ids:
            rng = np.random.default_rng(SEED+source)
            payload = hashlib.sha256(f'quality-fixture-{SEED}-{source}'.encode()).hexdigest()[:43]
            qr = qrcode.QRCode(error_correction=qrcode.constants.ERROR_CORRECT_M, box_size=4, border=4)
            qr.add_data(payload); qr.make(fit=True)
            base = qr.make_image(fill_color='black', back_color='white').convert('L').resize((192,192), Image.Resampling.NEAREST)
            # Balanced variants. Labels are a frozen severity rubric, not decoder success.
            for variant in range(12):
                image = base.copy()
                label = int(variant < 6)
                if variant == 0: kind, severity = 'clean', 0.0
                elif variant in (1,2):
                    kind='blur'; severity=float(rng.uniform(.15,.55)); image=image.filter(ImageFilter.GaussianBlur(severity))
                elif variant in (3,4):
                    kind='low_light'; severity=float(rng.uniform(.65,.90)); image=ImageEnhance.Brightness(image).enhance(severity)
                elif variant == 5:
                    kind='crop'; severity=float(rng.uniform(.01,.035)); n=int(192*severity); image=image.crop((n,n,192-n,192-n)).resize((192,192),Image.Resampling.NEAREST)
                elif variant in (6,7):
                    kind='blur'; severity=float(rng.uniform(3.0,5.0)); image=image.filter(ImageFilter.GaussianBlur(severity))
                elif variant in (8,9):
                    kind='low_light'; severity=float(rng.uniform(.05,.20)); image=ImageEnhance.Brightness(image).enhance(severity)
                else:
                    kind='crop'; severity=float(rng.uniform(.26,.38)); n=int(192*severity); image=image.crop((n,n,192,192)).resize((192,192),Image.Resampling.NEAREST)
                filename=f'{split}/qr-{source:03d}-{variant:02d}.png'
                target=DATA/filename; target.parent.mkdir(parents=True,exist_ok=True); image.save(target)
                manifest.append({'file':filename,'source':source,'split':split,'label':label,'kind':kind,'severity':severity,'synthetic':True})
    catalogue=json.dumps({'seed':SEED,'sources':splits,'samples':manifest},indent=2)
    (DATA/'manifest.json').write_text(catalogue)
    (ROOT/'ml/dataset-manifest.json').write_text(catalogue)
    return manifest

def train():
    tf.keras.utils.set_random_seed(SEED)
    tf.config.experimental.enable_op_determinism()
    ART.mkdir(parents=True,exist_ok=True); PUBLIC.mkdir(parents=True,exist_ok=True)
    manifest=generate()
    def load(split):
        rows=[r for r in manifest if r['split']==split]
        return np.stack([preprocess(Image.open(DATA/r['file'])) for r in rows]),np.array([r['label'] for r in rows],dtype=np.float32)
    x,y=load('train'); vx,vy=load('validation'); tx,ty=load('test')
    model=tf.keras.Sequential([
        tf.keras.layers.Input((64,64,1),name='pixels'),
        tf.keras.layers.Conv2D(8,3,activation='relu'),tf.keras.layers.MaxPool2D(),
        tf.keras.layers.Conv2D(16,3,activation='relu'),tf.keras.layers.MaxPool2D(),
        tf.keras.layers.Conv2D(24,3,activation='relu'),tf.keras.layers.MaxPool2D(),
        tf.keras.layers.Flatten(),tf.keras.layers.Dense(24,activation='relu'),tf.keras.layers.Dense(1,activation='sigmoid',name='apt_probability')])
    model.compile(optimizer=tf.keras.optimizers.Adam(.001),loss='binary_crossentropy',metrics=['accuracy'])
    # Test set is not involved in training, checkpoint selection, or threshold choice.
    history=model.fit(x,y,validation_data=(vx,vy),epochs=18,batch_size=32,verbose=2,
        callbacks=[tf.keras.callbacks.ModelCheckpoint(str(ART/'quality.keras'),monitor='val_loss',save_best_only=True)])
    model=tf.keras.models.load_model(ART/'quality.keras')
    export(model,tx,ty,manifest,history.history)

def export(model,tx,ty,manifest,history):
    @tf.function(input_signature=[tf.TensorSpec([None,64,64,1],tf.float32,name='pixels')])
    def inference(pixels): return {'apt_probability':model(pixels,training=False)}
    destination=PUBLIC/'qr-quality.onnx'
    tf2onnx.convert.from_function(inference,input_signature=inference.input_signature,opset=13,output_path=str(destination))
    session=ort.InferenceSession(str(destination),providers=['CPUExecutionProvider'])
    keras=model.predict(tx,verbose=0).reshape(-1)
    predicted=session.run(None,{'pixels':tx})[0].reshape(-1)
    error=float(np.max(np.abs(keras-predicted)))
    assert error < 1e-5, f'Python ONNX parity failed: {error}'
    labels=predicted>=.5
    tn=int(np.sum((ty==0)&~labels));fp=int(np.sum((ty==0)&labels));fn=int(np.sum((ty==1)&~labels));tp=int(np.sum((ty==1)&labels))
    report={'seed':SEED,'synthetic_only':True,'real_images':0,'split_sources':{'train':72,'validation':24,'test':24},
        'split_images':{'train':864,'validation':288,'test':288},'positive_class':'apta','threshold':.5,
        'confusion_matrix_true_rows_predicted_columns':[[tn,fp],[fn,tp]],'class_order':['no_apta','apta'],
        'accuracy':(tn+tp)/len(ty),'precision':tp/max(1,tp+fp),'recall':tp/max(1,tp+fn),
        'keras_onnx_max_abs_error':error,'onnx_bytes':destination.stat().st_size,'parameters':model.count_params(),
        'onnx_sha256':hashlib.sha256(destination.read_bytes()).hexdigest(),'history':history}
    (ROOT/'ml/metrics.json').write_text(json.dumps(report,indent=2))
    # All held-out images and their reference tensors/scores, for actual browser parity.
    parity=[]
    for i,row in enumerate(r for r in manifest if r['split']=='test'):
        target=PUBLIC/'parity'/Path(row['file']).name;target.parent.mkdir(parents=True,exist_ok=True)
        target.write_bytes((DATA/row['file']).read_bytes())
        parity.append({'file':'parity/'+target.name,'source':row['source'],'label':row['label'],'kind':row['kind'],
            'probability':float(predicted[i]),'pixels':tx[i].reshape(-1).tolist()})
    # Reference tensors are test-only, not precached in the portal (about 20 MB).
    (ART/'parity.json').write_text(json.dumps(parity,separators=(',',':')))
    (PUBLIC/'metadata.json').write_text(json.dumps({k:v for k,v in report.items() if k!='history'},indent=2))
    print(json.dumps({k:v for k,v in report.items() if k!='history'},indent=2))

if __name__=='__main__':
    parser=argparse.ArgumentParser();parser.add_argument('--export-only',action='store_true');args=parser.parse_args()
    if args.export_only:
        manifest=json.loads((DATA/'manifest.json').read_text())['samples']
        rows=[r for r in manifest if r['split']=='test']
        history=json.loads((ROOT/'ml/metrics.json').read_text()).get('history',{})
        export(tf.keras.models.load_model(ART/'quality.keras'),np.stack([preprocess(Image.open(DATA/r['file'])) for r in rows]),np.array([r['label'] for r in rows]),manifest,history)
    else: train()
