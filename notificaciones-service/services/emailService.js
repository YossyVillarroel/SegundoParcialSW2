const nodemailer = require('nodemailer');

class EmailService {
    constructor() {
        this.transporter = null;
        this.configurar();
    }

    configurar() {
        this.transporter = nodemailer.createTransport({
            service: 'gmail',
            auth: {
                user: process.env.EMAIL_USER,
                pass: process.env.EMAIL_PASS
            }
        });

        console.log(`📧 Email configurado: ${process.env.EMAIL_USER}`);
    }

    async enviarEmail(destinatario, asunto, mensaje) {
        try {
            const mailOptions = {
                from: `"Biblioteca - Sistema Inteligente" <${process.env.EMAIL_USER}>`,
                to: destinatario,
                subject: asunto,
                html: this.generarHTML(mensaje)
            };

            const info = await this.transporter.sendMail(mailOptions);

            console.log(`✅ Email enviado a ${destinatario}: ${info.messageId}`);

            return {
                enviado: true,
                messageId: info.messageId,
                destinatario,
                timestamp: new Date()
            };
        } catch (error) {
            console.error('Error enviando email:', error);
            throw error;
        }
    }

    async enviarNotificacionPrestamo(destinatario, libro, fechaDevolucion) {
        const asunto = '📚 Recordatorio de Devolución de Libro';
        const mensaje = `
            <h2>Recordatorio de Devolución</h2>
            <p>Estimado usuario,</p>
            <p>Le recordamos que tiene pendiente la devolución del siguiente libro:</p>
            <ul>
                <li><strong>Libro:</strong> ${libro}</li>
                <li><strong>Fecha de devolución:</strong> ${fechaDevolucion}</li>
            </ul>
            <p>Por favor, acérquese a la biblioteca para realizar la devolución.</p>
            <p>Gracias por usar nuestro sistema.</p>
        `;

        return await this.enviarEmail(destinatario, asunto, mensaje);
    }

    async enviarResumenAccesos(destinatario, accesos) {
        const asunto = '📊 Resumen de Accesos a la Biblioteca';
        const mensaje = `
            <h2>Resumen de tus Accesos</h2>
            <p>Estimado usuario,</p>
            <p>A continuación te presentamos un resumen de tus últimos accesos:</p>
            <table border="1" cellpadding="10" style="border-collapse: collapse;">
                <thead>
                    <tr>
                        <th>Fecha</th>
                        <th>Hora Entrada</th>
                        <th>Hora Salida</th>
                        <th>Tiempo</th>
                    </tr>
                </thead>
                <tbody>
                    ${accesos.map(a => `
                        <tr>
                            <td>${a.fecha}</td>
                            <td>${a.horaEntrada}</td>
                            <td>${a.horaSalida}</td>
                            <td>${a.tiempo} min</td>
                        </tr>
                    `).join('')}
                </tbody>
            </table>
            <p>Total de visitas: ${accesos.length}</p>
        `;

        return await this.enviarEmail(destinatario, asunto, mensaje);
    }

    generarHTML(contenido) {
        return `
            <!DOCTYPE html>
            <html>
            <head>
                <meta charset="UTF-8">
                <style>
                    body {
                        font-family: Arial, sans-serif;
                        line-height: 1.6;
                        color: #333;
                    }
                    .container {
                        max-width: 600px;
                        margin: 0 auto;
                        padding: 20px;
                    }
                    .header {
                        background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
                        color: white;
                        padding: 20px;
                        text-align: center;
                        border-radius: 5px 5px 0 0;
                    }
                    .content {
                        background: #f9f9f9;
                        padding: 20px;
                        border-radius: 0 0 5px 5px;
                    }
                    .footer {
                        text-align: center;
                        margin-top: 20px;
                        color: #666;
                        font-size: 12px;
                    }
                </style>
            </head>
            <body>
                <div class="container">
                    <div class="header">
                        <h1>📚 Sistema de Biblioteca</h1>
                    </div>
                    <div class="content">
                        ${contenido}
                    </div>
                    <div class="footer">
                        <p>Este es un mensaje automático del Sistema de Biblioteca</p>
                        <p>Por favor no responder a este correo</p>
                    </div>
                </div>
            </body>
            </html>
        `;
    }

    async verificarConexion() {
        try {
            await this.transporter.verify();
            console.log('✅ Conexión de email verificada');
            return true;
        } catch (error) {
            console.error('❌ Error verificando conexión de email:', error);
            return false;
        }
    }
}

module.exports = new EmailService();
