# Entrenador

App web para el móvil: semáforo diario de forma (FC en reposo, sueño, carga y check-in) con datos de Garmin a través de intervals.icu, sesión del día adaptada y envío de entrenos al reloj.

Todo se ejecuta en el navegador. El Athlete ID y la API key de intervals.icu se guardan solo en el dispositivo (localStorage) y únicamente se envían a intervals.icu. El repositorio no contiene datos personales.

- `plan.js`: biblioteca de sesiones, calendario del bloque y variantes por color.
- `engine.js`: cliente de intervals.icu, semáforo y gestión del calendario.
- `app.js` / `index.html`: interfaz.

## Revisión semanal

Cada domingo una tarea programada de Claude ejecuta `coach/datos.mjs`, decide la semana siguiente según `coach/INSTRUCCIONES.md` y publica una propuesta con `coach/publicar.mjs` como nota en intervals.icu. La app la muestra arriba: al aceptarla pasa a ser el plan de esa semana (`review.js` valida formato y límites de carga, en la app y al publicar).

Al publicar una versión nueva, sube a la vez `APP_VERSION` en `app.js` y `version.txt`: la app se recarga sola al detectarla.

## Registro de fuerza

La tarjeta «Registrar fuerza» (`fuerza.js`) lee los ejercicios de las notas de la sesión (líneas `1. Nombre: 3×8 …`) y guarda kilos, series y RPE como actividad manual `WeightTraining` en intervals.icu, con una carga estimada a partir del RPE y los minutos. La revisión semanal la recibe en `fuerza_registrada` y `progresion_fuerza`.

## Pedir a la IA

El cuadro **Pedir a la IA** guarda tu petición como nota en intervals.icu y lanza el flujo `ia.yml` de GitHub, que despierta a la tarea programada de Claude (la misma de la revisión semanal) por su API. Claude lee la petición (`coach/peticion.mjs`), sigue `coach/AJUSTE.md` y publica un ajuste de la semana que aceptas o descartas en **Propuestas**.

Necesita, una vez: el secreto `ROUTINE_TOKEN` en GitHub (token del disparador API de la tarea en claude.ai) y, en la app, un token de GitHub de grano fino con **Actions: Read and write** solo para este repositorio.
