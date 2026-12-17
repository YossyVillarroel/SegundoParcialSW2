<?php
return [
    'endpoint'=>env('DYNAMODB_ENDPOINT', 'http://dynamodb:8000'),
    'table'=>env('DYNAMODB_TABLE', 'biblioteca_accesos'),
    'region'=>env('AWS_DEFAULT_REGION', 'us-east-1'),
    // DynamoDB Local no autentica: identificadores ficticios, nunca usar en AWS real.
    'key'=>env('AWS_ACCESS_KEY_ID', 'localdemo'), 'secret'=>env('AWS_SECRET_ACCESS_KEY', 'localdemo'),
    'rabbit_host'=>env('RABBITMQ_HOST', 'control-accesos-rabbitmq'),
    'rabbit_user'=>env('ACCESS_RABBIT_USER'), 'rabbit_password'=>env('ACCESS_RABBIT_PASSWORD'),
    'queue'=>'accesos.eventos.pendientes',
    'issuer'=>env('KEYCLOAK_ISSUER_URI'), 'jwks'=>env('KEYCLOAK_JWK_SET_URI'),
    'audience'=>'biblioteca-backend',
];
