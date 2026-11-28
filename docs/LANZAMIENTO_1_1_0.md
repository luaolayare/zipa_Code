# Lanzamiento 1.1.0 · Publicidad, menú ordenado, opciones de producto y registro más claro

Estado: **preparado en local**, rama `feature/publicidad-pruebas` (apps, base y panel) y rama `feature/web-planes` (web).
Probado en el proyecto de **pruebas** (`ayvugzpidvafjiqzlqwc`). Nada de esto está en producción.
Cada paso de abajo se hace **solo con autorización** y en este orden.

## Qué trae

**App de clientes (1.1.0)**
- Pop-up publicitario: uno por municipio y día; cada celular lo ve como máximo cada 72 horas. Lleva la etiqueta «Publicidad».
- Destacados en slider: avanza solo, se detiene en cada tarjeta y muestra puntos; hasta 24 destacados por municipio, en rotación.
- Categorías con «Filtros»: todas las subcategorías y el orden, con el conteo antes de aplicar.
- Ficha del negocio: menú con pestañas por sección, barra fija, 4 productos por sección y «Ver los N».
- Opciones de producto («desde $X · 3 opciones») y lista de opciones en el detalle.
- El teclado ya no tapa los campos en Android («Solicitar reserva»).

**App de negocios (1.1.0)**
- Catálogo por carpetas (abrir y cerrar, «Agregar a la sección», cambiar el nombre de la sección).
- Opciones por producto (hasta 8, con precio y disponibilidad).
- Horario por días y franjas (se guarda el mismo texto de antes).
- Cédula o NIT: se elige el tipo; el NIT valida el dígito de verificación.
- «Ver cómo quedó» agrega solo el plato que quedó escrito; el teclado ya no tapa los campos.

**Las dos apps**
- Casilla de registro: «Confirmo que tengo 18 años o más, acepto los Términos…».
- `android.hardware.screen.portrait` opcional (advertencia de Play).
- Actualizaciones por aire (EAS Update) listas: `runtimeVersion` = versión de la app; canales `production` y `preview`.

**Base de datos**
- `0027_publicidad.sql` (pop-ups, cupo y rotación de destacados, reporte, eventos de analítica).
- `0028_opciones_producto.sql` (opciones de producto, máximo 8, con RLS).

**Panel** · sección «Publicidad». **Web** · sección «Planes» y textos legales con la publicidad (vigencia 28/11/2026).

## Pasos para publicar (en este orden)

1. **Subir la rama y esperar CI en verde** (typecheck, lint, pruebas y `supabase/ci/probar_permisos.sql`, que ya prueba 0027 y 0028).
   - En este computador el lint marca `import/no-unresolved` en `notificaciones.ts` y `media.ts`. Son archivos sin cambios que en CI pasaban; CI lo confirma.
2. **Migraciones en producción, ANTES de las apps.** Las apps 1.1.0 leen `product_options` y fallan sin la 0028. Las versiones 1.0.0 siguen funcionando con ellas.
   ```
   cd C:\app_busqueda            # vinculado a producción
   npx supabase db push --remote --dry-run   # debe listar solo 0027 y 0028
   npx supabase db push --remote --yes
   ```
3. **Fusionar a `main`** (`feature/publicidad-pruebas`) y **publicar la web** (fusionar `feature/web-planes` a `main`; Cloudflare la publica sola).
4. **Builds de producción (AAB)**, una por app. EAS sube solo el número de versión de Android (`autoIncrement`).
   ```
   cd apps\clientes ; npx eas build --platform android --profile production
   cd apps\negocios ; npx eas build --platform android --profile production
   ```
5. **Play Console** (cada app):
   - Subir el AAB a **Prueba cerrada - Alpha** y enviar a revisión.
   - App de clientes: **Contenido de la app → Anuncios → «Sí, contiene anuncios»** (pop-up y destacados pagados).
   - Ficha de Play: actualizar la descripción con las ciudades (hoy dice solo Zipaquirá).
6. **Avisar a los testers** que actualicen desde Play Store (misma cuenta de Google con la que se inscribieron).

## Después: actualizaciones por aire

Solo para cambios de pantallas, textos o lógica en JavaScript; nada de permisos ni librerías nativas. Llegan a quien ya tenga la 1.1.0.
```
cd apps\clientes ; npx eas update --channel production --environment production --message "…"
```
Si un cambio necesita algo nativo, se sube la versión (1.2.0) y se hace un build nuevo.

## Limpieza en el proyecto de pruebas (cuando se termine de probar)
- Productos con descripción `PRUEBA-MENU` de «Arepas Mamá Inés (prueba)».
- Pop-ups y destacados con nota `PRUEBA`.
- Cuentas `tutorial-negocio@…`, `tutorial-cliente@…` y la reseña de `cliente2` en «Café El Arrayán (prueba)» (`node tutorial-negocios.js limpiar`, `node tutorial-clientes.js limpiar`).
