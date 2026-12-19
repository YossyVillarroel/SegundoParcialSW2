FROM php:8.3-cli-bookworm
RUN apt-get update && apt-get install -y --no-install-recommends libonig-dev libxml2-dev libzip-dev libpng-dev unzip git python3 python3-venv tzdata \
    && docker-php-ext-install mbstring pcntl sockets bcmath simplexml dom zip gd \
    && rm -rf /var/lib/apt/lists/*
COPY --from=composer:2 /usr/bin/composer /usr/local/bin/composer
WORKDIR /app
COPY clustering/requirements.txt /tmp/clustering-requirements.txt
RUN python3 -m venv /opt/analytics && /opt/analytics/bin/pip install --no-cache-dir -r /tmp/clustering-requirements.txt
ENV OMP_NUM_THREADS=1 OPENBLAS_NUM_THREADS=1 MKL_NUM_THREADS=1 PYTHONDONTWRITEBYTECODE=1
COPY composer.json composer.lock ./
RUN composer install --no-dev --no-interaction --prefer-dist --no-progress
COPY . .
RUN mkdir -p storage/logs storage/framework/cache/data bootstrap/cache \
    && chown -R www-data:www-data storage bootstrap/cache
USER www-data
EXPOSE 8000
CMD ["php", "artisan", "serve", "--host=0.0.0.0", "--port=8000"]
