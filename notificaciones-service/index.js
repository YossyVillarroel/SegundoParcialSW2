require('dotenv').config();
const express = require('express');
const cors = require('cors');
const bodyParser = require('body-parser');
const emailService = require('./services/emailService');
const agenteService = require('./services/agenteService');
const whatsappService = require('./services/whatsappService');

const app = express();
const PORT = process.env.PORT || 8001;

// Middleware
app.use(cors());
app.use(bodyParser.json());
app.use(bodyParser.urlencoded({ extended: true }));

// Servir archivos estáticos (para la interfaz web)
app.use(express.static('public'));

// Rutas de salud
app.get('/health', (req, res) => {
    res.json({
        status: 'OK',
        service: 'Notificaciones Service',
        timestamp: new Date().toISOString()
    });
});

// Rutas de Email
app.post('/api/email/enviar', async (req, res) => {
    try {
        const { destinatario, asunto, mensaje } = req.body;
        const resultado = await emailService.enviarEmail(destinatario, asunto, mensaje);
        res.json({ success: true, resultado });
    } catch (error) {
        res.status(500).json({ success: false, error: error.message });
    }
});

// Rutas del Agente Inteligente
app.post('/api/agente/consulta', async (req, res) => {
    try {
        const { mensaje, usuario, canal } = req.body;
        const respuesta = await agenteService.procesarConsulta(mensaje, usuario, canal);
        res.json({ success: true, respuesta });
    } catch (error) {
        res.status(500).json({ success: false, error: error.message });
    }
});

// ==================== RUTAS DE WHATSAPP ====================

// Obtener estado de WhatsApp
app.get('/api/whatsapp/status', (req, res) => {
    const status = whatsappService.getStatus();
    res.json({
        ready: status.ready,
        hasQR: status.hasQR,
        message: status.ready ? 'WhatsApp conectado' : 'Esperando escaneo de QR',
        timestamp: status.timestamp
    });
});

// Obtener imagen del QR code
app.get('/api/whatsapp/qr-image', (req, res) => {
    const qrImage = whatsappService.getQRCodeImage();

    if (!qrImage) {
        return res.status(404).json({ error: 'QR code no disponible' });
    }

    // Convertir data URL a buffer
    const base64Data = qrImage.replace(/^data:image\/png;base64,/, '');
    const imgBuffer = Buffer.from(base64Data, 'base64');

    res.writeHead(200, {
        'Content-Type': 'image/png',
        'Content-Length': imgBuffer.length
    });
    res.end(imgBuffer);
});

// Enviar mensaje por WhatsApp
app.post('/api/whatsapp/enviar', async (req, res) => {
    try {
        const { numero, mensaje } = req.body;

        if (!numero || !mensaje) {
            return res.status(400).json({
                success: false,
                error: 'Número y mensaje son requeridos'
            });
        }

        const resultado = await whatsappService.enviarMensaje(numero, mensaje);
        res.json({ success: true, resultado });
    } catch (error) {
        res.status(500).json({ success: false, error: error.message });
    }
});

// Iniciar servidor
app.listen(PORT, () => {
    console.log(`🚀 Servicio de Notificaciones ejecutándose en puerto ${PORT}`);
    console.log(`📧 Email configurado: ${process.env.EMAIL_USER}`);
    console.log(`🤖 Agente: ${process.env.AGENT_NAME}`);
    console.log(`📱 Inicializando WhatsApp...`);

    // Inicializar WhatsApp
    try {
        whatsappService.inicializar();
    } catch (error) {
        console.error('❌ Error al inicializar WhatsApp:', error.message);
        console.log('⚠️  El servicio continuará sin WhatsApp');
    }
    console.log(`✅ Servicio listo - Email y Agente IA activos`);
});

// Manejo de errores no capturados
process.on('unhandledRejection', (error) => {
    console.error('Error no manejado:', error);
});
