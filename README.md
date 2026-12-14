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

## Novedades de la versión 3

- **Compras a meses:** al anotar una compra con tarjeta de crédito se elige 3, 6, 9, 12, 18 o 24 meses (o se dice "a 12 meses"). Cada mes cuenta solo la mensualidad y la muestra como "Pago 3 de 12".
- **Saldo por tarjeta:** lo que debías al agregarla + cargos hasta este mes − pagos que anotaste. También muestra lo que falta por cobrar a meses y el crédito disponible si pones el límite.
- **Pendientes:** luz, agua, predial, gas, teléfono, renta, etc., con monto, fecha y cada cuánto se pagan. Al tocar "Ya lo pagué" se anota el gasto y la fecha pasa sola al siguiente periodo.
- **Avisos:** dentro de la app, alarma en el calendario del teléfono (iPhone o Google Calendar) y notificaciones push.
- **Respaldo:** copia en la nube (Supabase) y archivo descargable que se puede recuperar.

## Avisos con la app cerrada (opcional)

1. Corre de nuevo `supabase.sql` (crea las tablas de avisos; es seguro correrlo otra vez).
2. En Supabase → **Edge Functions** → **Deploy a new function** → nombre `avisos`, pega `supabase/functions/avisos/index.ts` y desactiva **Verify JWT**. La función crea sola sus llaves de firma; nadie tiene que copiarlas.
3. En Supabase → **Integrations → Cron** → nuevo trabajo diario a las 15:00 UTC (9:00 de la mañana en México) que haga un POST a la función `avisos`.
4. En cada teléfono: Ajustes → **Activar avisos**. En iPhone primero hay que agregar la app a la pantalla de inicio y abrirla desde ahí.

Llamar la función de más no causa problemas: cada aviso se manda una sola vez por día.
