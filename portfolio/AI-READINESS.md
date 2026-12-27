# Verificación de indexabilidad del portfolio

- `npm ci`, `npm run build`, `npm run verify:ai`.
- El postbuild crea HTML visible sin JavaScript a partir de la misma información pública de la aplicación y una versión Markdown (portfolio.md).
- robots.txt declara permiso de búsqueda y preferencia contra entrenamiento; llms.txt y sitemap.xml referencian recursos que el build genera.
- Validar en Hostinger después de un despliegue autorizado: HTTPS y canonical de dominio, tipo MIME de Markdown, headers Link de recursos, negociación Accept: text/markdown si el hosting la soporta, respuesta HTTP 404 real para URLs inexistentes, acceso por crawlers y puntuación.
- public/.htaccess declara MIME y negociación Markdown en la raíz con módulos Apache compatibles y deja los demás recursos y errores 404 sin reescribir. Debe integrarse con la configuración activa de Hostinger sin sobreescribir reglas existentes; probar tras autorización. No se simulan servicios comerciales, precios, API de agentes, políticas ni acciones para aumentar una métrica.