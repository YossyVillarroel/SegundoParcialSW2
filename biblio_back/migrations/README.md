# Habilitacion de miembros

Antes del primer arranque actualizado, respaldar la base MySQL y ejecutar
001_miembro_habilitado.sql en la base existente. No borra tablas ni visitas;
los miembros existentes sin estado quedan deshabilitados. Puede repetirse.

Los perfiles ahora usan ddl-auto=validate y no ejecutan semillas al iniciar.
No sobrescribir estas opciones con create/create-drop. La migracion es manual,
no se ejecuta automaticamente. Una base vacia requiere su esquema inicial.

La mutation cambiarHabilitacionMiembro requiere el JWT existente en modo legacy.
En modo Keycloak exige ADMINISTRADOR. Ver keycloak/README.md desde la raiz
para la configuracion de transicion; no modificar la base para activar este modo.
