# Fase 2: orientación de calidad QR en React

Demo local: http://localhost:9000/accesos, sesión OPERADOR. Se evalúa una imagen
por segundo en el dispositivo con ONNX Runtime Web 1.22.0/WASM, un solo hilo.
No se transmiten ni guardan fotos. La guía nunca decide la habilitación ni
impide decodificar, guardar un Pendiente o enviarlo a NestJS. Si no carga el
modelo/runtime aparece un aviso y el lector sigue funcionando.

## Dataset y etiquetas

Semilla `20261112`. `dataset-manifest.json` identifica cada origen, conjunto,
imagen, transformación, intensidad y etiqueta. Los PNG completos se regeneran
en `data/` (ignorado); las 288 imágenes de prueba se incluyen en
`../public/quality/parity/` para repetir la demo. Son QR ficticios de 43 caracteres
derivados por SHA-256, sin datos personales y sin correspondencia con miembros.

Primero se permutan los 120 orígenes con NumPy y se asignan 72 a entrenamiento,
24 a validación y 24 a prueba. Solo después se crean 12 variantes por origen.
No se dividen aleatoriamente las imágenes aumentadas. Ningún QR de origen
aparece en varios conjuntos: 864/288/288 imágenes, clases balanceadas.

Etiquetas fijadas antes de entrenar, por severidad conocida de la transformación:

| Variante | Etiqueta | Regla a resolución 192 × 192 |
|---|---|---|
| 0 | Apta | QR nítido completo, margen de 4 módulos |
| 1–2 | Apta | Desenfoque gaussiano, radio 0,15–0,55 píxeles |
| 3–4 | Apta | Brillo multiplicado por 0,65–0,90 |
| 5 | Apta | Recorte simétrico del 1–3,5 % por borde (dentro del margen) |
| 6–7 | No apta | Desenfoque gaussiano, radio 3–5 píxeles |
| 8–9 | No apta | Brillo multiplicado por 0,05–0,20 |
| 10–11 | No apta | Recorte superior e izquierdo del 26–38 %, destruye localizadores |

Las etiquetas describen esta rúbrica de calidad visual. No provienen del éxito
de un decodificador ni de anotación humana de fotos. No incluyen severidades
intermedias, perspectiva, reflejos, ruido de sensor, fondos complejos ni QR
ausente. Una captura "apta" no garantiza lectura ni autoriza un ingreso.

## Entrenamiento y métricas

Python 3.11, TensorFlow/Keras CPU 2.15.1, dependencias exactas en
`requirements.lock.txt`; imagen base fijada por digest. `train.py` fija semillas y
operaciones deterministas, desactiva oneDNN y usa dos hilos CPU.

CNN: Conv2D 8/16/24 filtros 3×3 con ReLU y MaxPool después de cada convolución,
Flatten, Dense 24/ReLU y salida sigmoide; **25.513 parámetros**. Adam 0,001,
binary cross-entropy, batch 32, 18 épocas; se conserva el checkpoint con menor
`val_loss`. El conjunto de prueba no decide checkpoint ni umbral (fijo en 0,5).

Resultados ejecutados, **solo sintéticos**: 288 imágenes de 24 QR de prueba,
144 por clase; **0 capturas reales**. Filas reales, columnas predichas:

| | No apta | Apta |
|---|---:|---:|
| No apta | 144 | 0 |
| Apta | 0 | 144 |

Accuracy **100 %**, precisión de "apta" **100 %**, recall de "apta" **100 %**.
Este resultado refleja transformaciones deliberadamente separadas y fáciles;
no estima la calidad en teléfonos/cámaras reales. Las variantes del mismo
origen tampoco son observaciones independientes.

`metrics.json` conserva métricas, historia, tamaño y SHA-256 del modelo. ONNX:
**105.625 bytes**. Máxima diferencia Keras → ONNX Python: **1,1921×10⁻⁷**.
`browser-metrics.json` registra la equivalencia ejecutada en Chrome contra las
288 referencias Python (tolerancia de píxeles 10⁻⁷, probabilidades 10⁻⁵).
Resultado observado: error de píxeles **0**, error máximo de probabilidad
**2,3842×10⁻⁷**, misma matriz de confusión. Las **3 pruebas E2E pasaron**:
paridad completa, guía con cámara simulada/fallo del modelo y suite offline
con registro único, recarga, reconexión y respuesta perdida.

## Preprocesamiento y funcionamiento offline

La guía toma el 60 % central del lado corto del video original. Para cada
imagen cuadrada, Python y TypeScript aplican los mismos índices explícitos de
vecino más cercano: `floor(i * lado / 64)`, media RGB dividida por 765, float32,
tensor NHWC `[1,64,64,1]`. El lector html5-qrcode conserva su propio encuadre.
La paridad prueba imágenes PNG completas y la ruta real de inferencia del
escáner, no una implementación alternativa del modelo.

`scripts/prepare-quality.cjs` copia exactamente los archivos WASM/MJS de la
versión npm fijada. El portal sirve `/modules/react/quality/`, sin CDN. El MJS
necesita MIME JavaScript (configurado en Nginx). El manifest/cache existente del
service worker incluye automáticamente modelo, runtime e imágenes de demo:
aproximadamente 12,3 MB de activos de calidad, de los cuales 11,2 MB son WASM.
Hay que terminar la primera carga online antes de desconectar. No se cachean
API ni credenciales; no se añadió un segundo service worker.

## Comandos PowerShell, desde la raíz del repositorio

Construir el entorno aislado y generar dataset, entrenar y exportar:

```powershell
docker build -t biblioteca-qr-training:local control-accesos-web/ml
docker run --rm --mount "type=bind,source=$((Get-Location).Path)\control-accesos-web,target=/work" biblioteca-qr-training:local
```

Reexportar desde el checkpoint guardado, sin volver a entrenar (requiere la
ejecución anterior, que crea `ml/artifacts/quality.keras`):

```powershell
docker run --rm --mount "type=bind,source=$((Get-Location).Path)\control-accesos-web,target=/work" biblioteca-qr-training:local python ml/train.py --export-only
```

Reconstruir exclusivamente el portal y repetir la demo automatizada:

```powershell
docker compose --env-file .env.control-accesos -f docker-compose.single-spa.yml up -d --build --no-deps biblioteca-shell
node keycloak/run-browser-tests.cjs qr-quality.spec.ts offline-access.spec.ts
```

Las pruebas usan Chrome instalado y las cuentas de prueba de la configuración
local existente, sin imprimir secretos. La primera compara todos los tensores
y predicciones; la segunda prueba cámara simulada apta/no apta online y offline
y ausencia del modelo sin bloquear lectura. La suite offline existente emite
un QR temporal, conserva Pendiente al recargar, sincroniza y comprueba MongoDB
y Vue; cubre además respuesta perdida, ID estable, FIFO y cambio de cuenta.
El miembro, QR y cuenta temporal se retiran; recibos técnicos y eventos se
conservan para deduplicación/auditoría.

Para una demo visual manual, iniciar OPERADOR en `/accesos`, activar cámara y
presentar un QR de prueba completo y después desenfocado/oscuro/recortado.
Usar DevTools → Network → Offline, recargar y repetir; volver Online para
sincronizar. Solo una confirmación del servidor cambia Pendiente a Confirmado.
Los QR sintéticos públicos solo prueban imagen: NestJS los rechaza como
desconocidos; para un acceso confirmado usar un QR emitido para un miembro de
prueba habilitado.

Pendiente: capturar y etiquetar fotos reales con consentimiento, agrupar por
QR de origen antes de dividir, incluir dificultades intermedias y evaluar en
cámaras físicas y dispositivos con pocos recursos. La validación de esta fase
usa cámara simulada, no física.

Referencias técnicas: [configuración y rutas WASM de ONNX Runtime Web](https://onnxruntime.ai/docs/tutorials/web/env-flags-and-session-options.html),
[exportación tf2onnx desde tf.function](https://github.com/onnx/tensorflow-onnx/blob/main/examples/getting_started.py).
