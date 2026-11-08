const { Client, LocalAuth } = require('whatsapp-web.js');
const qrcode = require('qrcode-terminal');
const agenteService = require('./agenteService');

class WhatsAppService {
    constructor() {
        this.client = null;
        this.isReady = false;
        this.qrCode = null;
        this.qrCodeImage = null;
    }

    inicializar() {
        console.log('📱 Inicializando cliente de WhatsApp...');

        this.client = new Client({
            authStrategy: new LocalAuth({
                clientId: 'biblioteca-bot'
            }),
            puppeteer: {
                headless: true,
                args: ['--no-sandbox', '--disable-setuid-sandbox']
            }
        });

        // Evento: QR Code generado
        this.client.on('qr', (qr) => {
            console.log('📱 Escanea este código QR con WhatsApp:');
            qrcode.generate(qr, { small: true });
            this.qrCode = qr;

            // Generar imagen QR para la interfaz web
            const QRCode = require('qrcode');
            QRCode.toDataURL(qr, (err, url) => {
                if (!err) {
                    this.qrCodeImage = url;
                }
            });
        });

        // Evento: Cliente listo
        this.client.on('ready', () => {
            console.log('✅ WhatsApp Bot está listo!');
            this.isReady = true;
        });

        // Evento: Mensaje recibido
        this.client.on('message', async (message) => {
            console.log(`📩 Mensaje recibido de ${message.from}: ${message.body}`);

            // Ignorar mensajes de grupos y propios
            if (message.from.includes('@g.us') || message.fromMe) {
                return;
            }

            try {
                // Procesar con el agente inteligente
                const respuesta = await agenteService.procesarConsulta(
                    message.body,
                    message.from,
                    'whatsapp'
                );

                // Enviar respuesta
                await message.reply(respuesta.mensaje);

                console.log(`✅ Respuesta enviada a ${message.from}`);
            } catch (error) {
                console.error('Error procesando mensaje:', error);
                await message.reply('Lo siento, ocurrió un error procesando tu consulta. Por favor intenta de nuevo.');
            }
        });

        // Evento: Autenticación fallida
        this.client.on('auth_failure', (msg) => {
            console.error('❌ Fallo de autenticación:', msg);
        });

        // Evento: Desconectado
        this.client.on('disconnected', (reason) => {
            console.log('❌ WhatsApp desconectado:', reason);
            this.isReady = false;
        });

        // Inicializar cliente
        this.client.initialize();
    }

    async enviarMensaje(numero, mensaje) {
        if (!this.isReady) {
            throw new Error('WhatsApp no está listo. Escanea el código QR primero.');
        }

        try {
            // Formatear número (agregar @c.us si no lo tiene)
            const chatId = numero.includes('@c.us') ? numero : `${numero}@c.us`;

            await this.client.sendMessage(chatId, mensaje);

            console.log(`✅ Mensaje enviado a ${numero}`);
            return { enviado: true, numero, timestamp: new Date() };
        } catch (error) {
            console.error('Error enviando mensaje:', error);
            throw error;
        }
    }

    getStatus() {
        return {
            ready: this.isReady,
            hasQR: this.qrCode !== null,
            timestamp: new Date().toISOString()
        };
    }

    getQRCodeImage() {
        return this.qrCodeImage;
    }

    async destruir() {
        if (this.client) {
            await this.client.destroy();
            console.log('WhatsApp cliente destruido');
        }
    }
}

// Exportar instancia única
module.exports = new WhatsAppService();
