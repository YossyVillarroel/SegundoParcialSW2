# Reutiliza la entrada oculta y el transporte por stdin del creador existente.
& (Join-Path $PSScriptRoot 'create-local-admin.ps1') -ApplicationRole OPERADOR
