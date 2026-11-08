FROM node:18-alpine

WORKDIR /app

# Copiar archivos de configuración
COPY package*.json ./

# Instalar dependencias
RUN npm install

# Copiar código fuente
COPY . .

# Exponer puerto
EXPOSE 4200

# Comando de inicio en modo desarrollo (más simple y confiable)
CMD ["npm", "start", "--", "--host", "0.0.0.0", "--poll"]
