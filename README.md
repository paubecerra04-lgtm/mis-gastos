# Mis gastos

App web (se instala en el celular) para llevar los gastos del mes con tarjetas y efectivo, pensada para personas mayores.

- Dictar el gasto con la voz ("compré un vuelo en Volaris con la BBVA Platinum por 725 pesos") y confirmarlo con un botón.
- Calendario tipo libreta, gráficas, tarjetas por banco (crédito o débito), letra ajustable, PIN opcional.
- Funciona en Android (Chrome) y iPhone (Safari). Se puede agregar a la pantalla de inicio.

## Seguridad
- Cada persona entra con su correo y contraseña (Supabase Auth). Las reglas de `supabase.sql` (RLS) hacen que cada cuenta solo vea sus propios registros.
- Nunca se guardan números de tarjeta ni datos del banco; la app rechaza nombres que parezcan números de tarjeta.
- Sin scripts externos: la librería de Supabase va incluida en `vendor/`. Política de seguridad de contenido (CSP) estricta en `index.html`.
- La clave de `config.js` es la clave pública de Supabase; es segura de publicar porque las reglas RLS protegen los datos.

## Configuración
1. Crear proyecto en Supabase y correr `supabase.sql` en el SQL Editor.
2. En Authentication: desactivar el registro público y crear a mano una cuenta por persona.
3. Poner la URL del proyecto y la clave pública en `config.js`.
