# CI/CD del portfolio

Cada PR hacia main ejecuta instalación reproducible, Jest, build y verificación de indexabilidad en GitHub Actions. No usa secretos ni publica. Sólo un push a main tras el merge exitoso genera el artefacto de producción, y un trabajo separado lo publica. El entorno GitHub production debe admitir exclusivamente main. No hay borrados remotos.

## Configuración necesaria

En Hostinger hPanel, verificar que el plan del dominio permite SSH/SFTP y rsync, habilitar SSH si el titular lo aprueba, comprobar la ruta absoluta del documento raíz del sitio y el hash de la clave del host contra la información de hPanel. No usar FTP sin cifrar. Revisar los archivos existentes y conservar las reglas de .htaccess que correspondan.

Guardar exclusivamente en los secretos del entorno GitHub production:

- HOSTINGER_SSH_HOST: IP o hostname de SSH indicado por Hostinger.
- HOSTINGER_SSH_PORT: puerto exacto (Hostinger suele usar 65002, no se presume).
- HOSTINGER_SSH_USER: usuario SSH del sitio.
- HOSTINGER_SSH_PRIVATE_KEY: clave privada exclusiva de despliegue, asociada a la clave pública autorizada; sin contraseña ni material en el repo.
- HOSTINGER_KNOWN_HOSTS: línea known_hosts con la clave del servidor cuyo fingerprint se validó en hPanel; no aceptar a ciegas ssh-keyscan.
- HOSTINGER_DEPLOY_PATH: ruta absoluta verificada, limitada al public_html del dominio maurotrejoportafolio.com.

Si hay un .htaccess de producción diferente al del build, el despliegue se detiene antes de subir archivos. Integrar reglas existentes y registrar su SHA256 revisado como variable del entorno production HOSTINGER_HTACCESS_BASELINE_SHA256. No utilizarla para saltarse una revisión.

El flujo falla de forma segura si faltan secretos o no coincide la clave de host/ruta. Los artefactos incluyen .htaccess y sólo la salida build probada, sin código fuente ni sourcemaps. Index.html se publica al final. El paso final comprueba los recursos públicos y HTML indexable. El esquema de Hostinger real requiere validar la compatibilidad del plan y ruta antes de habilitar el primer despliegue.