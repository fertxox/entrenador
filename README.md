# Entrenador

App web para el móvil: semáforo diario de forma (FC en reposo, sueño, carga y check-in) con datos de Garmin a través de intervals.icu, sesión del día adaptada y envío de entrenos al reloj.

Todo se ejecuta en el navegador. El Athlete ID y la API key de intervals.icu se guardan solo en el dispositivo (localStorage) y únicamente se envían a intervals.icu. El repositorio no contiene datos personales.

- `plan.js`: biblioteca de sesiones, calendario del bloque y variantes por color.
- `engine.js`: cliente de intervals.icu, semáforo y gestión del calendario.
- `app.js` / `index.html`: interfaz.
