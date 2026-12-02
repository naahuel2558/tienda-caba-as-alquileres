# Plataforma reutilizable de alquiler de cabañas

Base funcional y plan de producto para sitios de cabañas con catálogo público, disponibilidad y panel de administración. **Alpa Corral es la primera demostración**, pero el mismo código puede adaptarse a otros clientes cambiando marca, contenido, configuración y elementos visuales.

Plan de trabajo del servidor: [Backend plan](BACKEND_PLAN.md) (inglés simple, con palabras traducidas).

## Estado de la implementación

La base ya permite administrar cabañas, fotos, ocupaciones, notas privadas, cuentas y datos del sitio. Cada administrador puede cambiar su contraseña; esto cierra sus sesiones abiertas. Las fotos de cabañas todavía no publicadas requieren acceso de administrador. El público puede recorrer el catálogo, abrir una ficha, ver fechas ocupadas y consultar por WhatsApp si se configuró un número. El diseño actual es deliberadamente simple; las imágenes de la demostración y la identidad visual final se incorporarán después.

Cada cliente usa una instalación con su propia base de datos y carpeta de fotos. No hay pagos ni confirmación automática de reservas.

### Puesta en marcha local

Requiere Node.js 22 o posterior.

```bash
npm install
npm run setup
npm start
```

`setup` pide en una terminal interactiva el nombre y correo de **dos administradores**, genera claves aleatorias y las muestra una sola vez para guardarlas de forma segura. Luego abrí `http://localhost:3000/` para el sitio y `http://localhost:3000/admin.html` para el panel. Al iniciar no hay cabañas publicadas ni un WhatsApp real: cargalos desde el panel. Para cambiar el puerto, configurá `PORT`; para separar los archivos de cada cliente, configurá `DATA_DIR` con una ruta distinta para cada instalación. La base SQLite y las fotos se guardan allí, fuera de Git.

```bash
npm test
```

Para crear una copia de la base y las fotos:

```bash
npm run backup
```

El comando crea una carpeta fechada en `backups/`. Podés cambiar el destino con `BACKUP_DIR`; para un cliente real, guardá otra copia fuera del servidor. Ejecutalo cuando no se estén cambiando fotos. Antes de restaurar, detené el servidor y copiá `app.sqlite` y `uploads/` de esa carpeta al `DATA_DIR` de la instalación correcta.

La instalación de producción necesita HTTPS, almacenamiento persistente para `DATA_DIR`, copias de seguridad periódicas y `NODE_ENV=production` para la cookie segura. El alojamiento, dominio y mantenimiento se acuerdan para cada cliente. Este repositorio no está desplegado.

## Objetivo

Que una persona pueda descubrir una cabaña, ver sus características, ocupación y, si el cliente lo desea, precios publicados; luego consultar al vendedor por WhatsApp. Que el equipo administrador pueda mantener contenido, fotos, precios, calendario y anotaciones sin depender de un desarrollador para cada cambio. Que se pueda vender una nueva instalación sin reescribir la lógica principal.

## Decisiones de producto

- La primera versión recibe **consultas por WhatsApp**. No cobra, no confirma reservas automáticamente y no bloquea fechas al abrir el chat.
- El administrador registra las reservas confirmadas y los bloqueos manualmente. La disponibilidad publicada depende de que mantenga ese calendario al día.
- Cada cliente tendrá **al menos dos administradores**, con cuentas individuales. Los permisos diferenciados quedan como ampliación si un cliente los necesita.
- La cantidad de cabañas y fotos no está fijada: el cliente podrá agregarlas desde el panel. Las imágenes iniciales de la demostración las prepara quien desarrolla y comercializa esta plataforma; para cada venta se acordará quién carga los datos reales.
- La carga y gestión continua de fotos o textos por parte del equipo que comercializa la plataforma es un **servicio de mantenimiento pago**, separado de la autogestión incluida en el panel.
- El calendario público informa ocupación, sin mostrar identidad de huéspedes, importes, motivos de bloqueo ni notas internas.
- Las tarifas y condiciones definitivas de la estadía se acuerdan por WhatsApp con el vendedor de cada alojamiento.

Cada instalación debe tener sus propios datos, fotos, administradores, calendario y número de contacto. Como punto de partida técnico, conviene compartir una sola base de código y desplegar una instancia separada por cliente; evita mezclar información entre negocios y permite personalizar cada venta. Si más adelante se busca una operación centralizada de muchos clientes, se evaluará una arquitectura multicliente explícita.

## Configuración para vender a distintos clientes

- Marca, colores, tipografías, logo, textos de portada, localidad, datos de contacto y dominio configurables sin modificar la lógica de reservas.
- Componentes y páginas compartidos, con variantes visuales definidas para cada instalación. Las diferencias de diseño deben concentrarse en temas y componentes, no en copias completas del sitio.
- Cantidad variable de cabañas, fotos y administradores; no codificar un número fijo ni datos de Alpa Corral en las funciones centrales.
- Configuración por cliente para mostrar solo ocupación o también tarifas. Si muestra precios, indicar si son por noche u otra modalidad definida por ese cliente.
- Contenido y credenciales ficticios en la demostración, identificados como tales. Reemplazarlos antes de publicar la instalación de un cliente real.
- Entrega con instrucciones para que el cliente administre contenido y calendario. Ofrecer, por separado, un plan mensual para carga de contenido, actualizaciones, copias de seguridad y soporte, con responsabilidades y precio acordados.

## Sitio público

### Portada y catálogo

- Diseño moderno, centrado en fotografías del destino y de cada cabaña. La demostración usa Alpa Corral; cada cliente reemplaza destino y contenido. Galería vertical con secciones apiladas, composición editorial y carga progresiva de imágenes.
- Presentación breve del lugar y listado de cabañas con nombre, foto de portada, capacidad, servicios principales y enlace **Ver cabaña**.
- Navegación clara hacia cabañas y contacto. Diseño adaptable a celular, tablet y escritorio, priorizando el uso desde el celular.
- No mostrar una etiqueta genérica de «disponible» en las tarjetas si el visitante todavía no eligió fechas.

### Página propia de cada cabaña

- URL legible, galería vertical y visor de fotos; descripción, capacidad, dormitorios, camas, baños, servicios, reglas de estadía y ubicación aproximada.
- Calendario de disponibilidad y selección opcional de entrada y salida.
- Precio visible solo si está activado para ese cliente. Puede ser una tarifa por noche o un texto/modalidad configurada; evitar calcular un total cuando las reglas de cobro no estén definidas.
- Botón **Consultar por WhatsApp** que abre el chat del vendedor con un mensaje que incluya la cabaña y las fechas elegidas, si las hay. El número debe poder configurarse desde la administración.
- Aviso breve: la disponibilidad, el precio final, la seña, la estadía mínima y la cancelación se acuerdan por WhatsApp con el vendedor.
- Estados bien resueltos para una cabaña sin fotos, una imagen que no carga o un calendario que no puede consultarse.

### Contacto

- Página con WhatsApp como canal principal, teléfono o correo si el negocio los tiene, referencia de ubicación y horarios de respuesta solo si se confirman. La demostración usará datos ficticios claramente señalados.
- Enlaces de contacto claros y accesibles desde celular. No publicar una dirección exacta de la propiedad sin autorización del dueño.

### Accesibilidad y búsqueda

- Fotos con texto alternativo; contraste suficiente; foco visible; navegación por teclado; controles táctiles amplios.
- El calendario debe tener leyenda y texto, además de colores, para distinguir sus estados.
- Títulos, descripciones y URLs preparados para buscadores; imágenes optimizadas para una carga rápida.

## Panel de administración

Acceso con inicio de sesión y operaciones protegidas también en el servidor.

- Cuentas individuales para al menos dos administradores por cliente; registrar quién hizo cambios relevantes.
- Configurar marca, textos generales, datos de contacto, número de WhatsApp y modo de visualización de precios desde el panel o desde una configuración simple de la instalación, según el costo de implementación.

### Cabañas y contenido

- Crear, editar, publicar, despublicar y archivar cabañas.
- Modificar nombre, descripción, capacidad, distribución, servicios, reglas, ubicación aproximada y orden de aparición.
- Subir, reemplazar, reordenar y quitar fotos; elegir portada y escribir texto alternativo. Mostrar progreso y errores de carga.
- Pedir confirmación al eliminar contenido. Si una cabaña tiene historial de ocupación, archivarla en lugar de borrar sus datos.
- Mostrar cambios sin guardar, errores de validación y confirmación de guardado.
- Permitir que el cliente cargue y actualice su propio contenido. La operación delegada al proveedor se ofrece como mantenimiento mensual.

### Búsqueda, filtros y notas privadas

- Buscar cabañas por nombre y filtrar por estado de publicación, capacidad, servicios, disponibilidad y tareas pendientes.
- Agregar notas internas por cabaña, con categoría (mantenimiento, limpieza, compras u otra), prioridad, estado y fecha objetivo opcional. Ejemplo: «Revisar calefón antes del viernes».
- Ver y filtrar tareas abiertas. Las notas nunca aparecen en el sitio público ni en respuestas públicas de la API.

### Ocupación y calendario

- Vista de calendario por cabaña y vista general para el administrador.
- Crear, editar y cancelar ocupaciones. Registrar **reserva confirmada**, **bloqueo por mantenimiento** o **uso propio**; guardar referencia y observación privadas cuando haga falta.
- Una consulta o una reserva pendiente no bloquea el calendario público. Solo las reservas confirmadas y los bloqueos activos marcan días no disponibles.
- Evitar reservas o bloqueos activos superpuestos para la misma cabaña, con validación en la base de datos al guardar. Si aparece un conflicto, explicarlo y mostrar las fechas afectadas.
- Tratar la estadía como intervalo **[entrada, salida)**: la fecha de salida es el primer día libre y permite un nuevo ingreso ese mismo día.
- Usar fechas de calendario locales. Definir la zona horaria de Argentina para registros de cambios y recordatorios futuros.
- En público, mostrar únicamente **disponible/no disponible**, sin diferenciar el motivo privado de ocupación. Si todavía no se cargó información, indicar que la disponibilidad se confirma por WhatsApp; no interpretar un calendario vacío como garantía de disponibilidad.

## Modelo de datos inicial

| Entidad | Datos principales |
| --- | --- |
| Administrador | Identidad, credenciales protegidas, rol y estado |
| Cabaña | Nombre, URL legible, textos, capacidad, distribución, servicios, ubicación aproximada, estado y orden |
| Foto | Cabaña, archivo, posición, portada y texto alternativo |
| Ocupación | Cabaña, entrada, salida, tipo, estado, referencia y observación privada |
| Nota interna | Cabaña, texto, categoría, prioridad, estado y fecha objetivo |
| Registro de cambios | Usuario, acción, entidad y fecha |
| Configuración del sitio | Marca, destino, contacto, número de WhatsApp, tema y modo de precios |
| Tarifa publicada (opcional) | Cabaña, modalidad, importe visible, período de vigencia y texto aclaratorio |

Guardar las fotos en almacenamiento persistente y los metadatos en la base de datos. Validar tipo y tamaño de archivos, generar tamaños adecuados, y mantener copias de seguridad de datos e imágenes. La elección de herramientas y proveedor queda para la etapa técnica, según presupuesto y mantenimiento esperado.

## Tarifas y alcance comercial

Cada cliente decide si muestra solo ocupación o también precios. El panel debe permitir publicar un precio por noche o una modalidad descriptiva elegida por el alojamiento. Todo importe público se identifica como orientativo: la cotización, la seña y las condiciones se acuerdan por WhatsApp. La primera versión no necesita calcular el total de una estadía cuando las reglas del cliente son variables.

Si un cliente más adelante quiere cotizaciones automáticas, un especialista en tasación o gestión de alquileres tendrá que definir tarifa base, temporadas, fines de semana, feriados, estadía mínima, cargos y descuentos. El cálculo sumará las noches del intervalo **[entrada, salida)** más cargos explícitos menos descuentos. Pagos y reservas en línea quedan fuera del alcance inicial.

## Etapas de trabajo

1. **Base reutilizable y demostración.** Definir configuración por cliente, tema visual y datos ficticios de Alpa Corral; preparar las imágenes iniciales. Dibujar recorridos y pantallas clave.
2. **Sitio y administración de contenido.** Construir portada, catálogo, detalle, contacto, acceso de múltiples administradores y edición de cabañas y fotos.
3. **Disponibilidad y operación.** Incorporar ocupaciones, calendarios público y privado, búsqueda, filtros y notas internas.
4. **Venta e instalación para un cliente.** Cargar o delegar su contenido real, configurar marca, contacto, precios y dominio; revisar uso móvil y accesibilidad; acordar responsable de alojamiento, copias de seguridad, actualizaciones y soporte.
5. **Mejoras según uso real.** Evaluar tarifas por temporada, métricas, consultas estructuradas, integración con calendarios externos o reservas/pagos online.

### Criterios de aceptación de la primera versión

- Un visitante puede recorrer las cabañas, abrir la página de una, ver sus fotos y consultar por WhatsApp con el nombre correcto de la cabaña.
- El administrador puede crear una cabaña, editar todos sus datos, subir/reordenar/cambiar fotos y publicar o archivar sin tocar código.
- Al confirmar o cancelar una reserva, el calendario público refleja el cambio. Dos ocupaciones activas superpuestas para una misma cabaña no se pueden guardar.
- El administrador puede buscar y filtrar cabañas, crear notas y encontrar tareas pendientes; ningún visitante puede ver esas notas.
- Dos administradores del mismo cliente pueden entrar con cuentas distintas. Los datos de una instalación no aparecen en otra.
- Se puede cambiar marca, destino, contacto, estilo y cantidad de cabañas para una segunda venta sin copiar ni reescribir la lógica principal.
- El modo sin precios y el modo con precio publicado se muestran correctamente; ninguno presenta una cotización final como confirmada.
- El sitio funciona en celular y escritorio, y los flujos principales se pueden usar con teclado.

## Equipo y entregables por especialidad

| Especialidad | Entregable |
| --- | --- |
| Producto / tasación | Modos de precio publicable, datos para presupuestar, métricas y reglas comerciales opcionales por cliente |
| UX | Mapa de páginas, recorridos de visitante y administrador, estados vacíos y de error |
| UI | Identidad visual, diseño responsive, galería vertical, componentes y calendario accesible |
| Desarrollo full stack | Sitio público, panel, autenticación, carga de fotos y conexión con WhatsApp |
| Bases de datos | Modelo, reglas de integridad, privacidad, migraciones y copias de seguridad |
| Lógica y pruebas | Reglas de fechas, conflictos de ocupación, cálculo de noches y casos límite |

Las especialidades pueden trabajar en paralelo sobre sus entregables. La demostración se construye con datos ficticios; las reglas comerciales y el contenido real se cierran para cada venta antes de publicarla.

## Decisiones pendientes

Para la **demostración** falta definir el nombre y la identidad visual, las cabañas ficticias, el número ficticio de contacto y el nivel de personalización visual que se incluirá en el producto base. Un número de ejemplo no debe abrir un chat real con un tercero.

Para **cada cliente** se relevarán cantidad de cabañas y fotos, datos reales, administradores adicionales, marca, dominio, WhatsApp, precios visibles o no, modalidad de cobro, políticas comerciales y quién cargará contenido. También se acordará si el cliente administra alojamiento y actualizaciones o contrata el mantenimiento mensual. No se prevé sincronizar calendarios externos en la primera versión.

## Verificaciones previstas

Probar entradas y salidas contiguas, solapamientos parciales y totales, cancelaciones, bloqueos por mantenimiento, cabañas sin fotos, errores de carga, permisos del panel, privacidad de notas y el recorrido completo desde una ficha hasta WhatsApp. Revisar también las pantallas en tamaños de celular y escritorio con contenido real y nombres largos.
