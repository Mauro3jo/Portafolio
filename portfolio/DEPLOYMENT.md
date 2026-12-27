# CI/CD del portfolio

Cada PR hacia main ejecuta instalaciÃ³n reproducible, Jest, build y verificaciÃ³n de indexabilidad en GitHub Actions. No usa secretos ni publica. SÃ³lo un push a main tras el merge exitoso genera el artefacto de producciÃ³n, y un trabajo separado lo publica. El entorno GitHub production debe admitir exclusivamente main. No hay borrados remotos.

## ConfiguraciÃ³n necesaria

En Hostinger hPanel, crear una cuenta FTP exclusiva limitada al public_html de maurotrejoportafolio.com; no usar las credenciales principales ni las de otro sitio. Confirmar IP, hostname de TLS del servidor y puerto en hPanel. La validación local verificó TLS 1.3 en el IP del sitio 89.116.115.40 con SNI srv1310.hstgr.io (nombre de servidor server1310 confirmado en hPanel). El DNS del nombre de servidor tiene otra dirección, por eso se conecta expresamente al IP del sitio y se mantiene verificación estricta de CA y hostname TLS. Si Hostinger cambia el IP o servidor, verificar y actualizar ambas referencias seguras. El dominio ftp personalizado no pasó la validación de hostname; no deshabilitar TLS.

Guardar exclusivamente en los secretos del entorno GitHub production:

- HOSTINGER_FTPS_IP: IP del sitio indicado en hPanel.
- HOSTINGER_FTPS_HOST: nombre TLS oficial del servidor, verificado con el IP de hPanel.
- HOSTINGER_FTPS_PORT: puerto 21 para FTPS explícito.
- HOSTINGER_FTPS_USER: usuario adicional limitado al public_html de este sitio.
- HOSTINGER_FTPS_PASSWORD: contraseña de esa cuenta exclusiva; nunca en archivos, chat ni logs.

Si hay un .htaccess de producción diferente al del build, el despliegue se detiene sin subir archivos. Integrar reglas existentes y registrar su SHA256 revisado como variable del entorno production HOSTINGER_HTACCESS_BASELINE_SHA256. No utilizarla para saltarse una revisión.

El flujo falla si faltan secretos, el TLS o los peers no coinciden, la cuenta sale de la raíz, o no se supera la verificación de .htaccess. El modo de comprobación local con secretos inyectados de forma segura es python scripts/deploy_ftps.py build --check; no escribe. Se valida la cuenta dedicada desde hPanel además del control PWD. No se utiliza FTP plano ni una clave SSH de toda la cuenta.

Los artefactos contienen .htaccess y sólo build probado, sin código fuente ni sourcemaps. Cada archivo se sube a un nombre temporal único, se comprueba SHA256 y se renombra; no se borran archivos existentes. Index.html se publica al final. Si el servidor no permite renombrar sobre un archivo existente, se detiene sin eliminarlo, para revisión. El paso final comprueba recursos públicos y SHA exacto de release.
