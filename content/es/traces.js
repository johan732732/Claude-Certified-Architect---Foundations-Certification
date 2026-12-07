window.CCARF = window.CCARF || {};

(function () {
function viaOf(code) {
  const text = String(code || "").replace(/^\s+/, "");
  if (/^POST \/v1\/messages|^tools:|^messages:|^batch request|^results:|^schema:/.test(text)) return "api";
  if (/tool_choice|stop_reason|"max_tokens"|"input_schema"|"custom_id"|"tools"|"messages"/.test(text)) return "api";
  if (/^claude\b|^\/memory|^\/review-pr|^plan mode|^stdout:/.test(text)) return "cmd";
  if (/tool_result|isError|is_error|^Grep |^Edit |old_string|resource jira|^PreToolUse/.test(text)) return "tool";
  if (/tool_use/.test(text) || /^text:|^out:/.test(text)) return "model";
  return "run";
}
const send = (note, code) => ({ dir: "send", via: viaOf(code), note, code });
const back = (note, code) => ({ dir: "back", via: viaOf(code), note, code });
const act = (note, code) => ({ dir: "act", note, code });
const stop = (note, code) => ({ dir: "stop", note, code });
const fail = (note, code) => ({ dir: "fail", note, code });
const lane = (steps) => ({ steps });

CCARF.traces = {
  "1.1": {
    title: "Pedido 10091, llamada por llamada",
    fork: "¿Qué trae stop_reason?",
    goodWhen: "tool_use y, después, end_turn",
    badWhen: "max_tokens, o el texto dice que ya terminó",
    good: lane([
      send("El cliente pregunta si ya salió el reembolso del 10091. El programa arma la primera llamada con esa pregunta y las tools.", `user: "Has the refund for order 10091 gone out?"
POST /v1/messages
{
  "max_tokens": 1024,
  "tools": [
    { "name": "lookup_order" },
    { "name": "process_refund" }
  ],
  "messages": [
    {
      "role": "user",
      "content": "Has the refund for order 10091 gone out?"
    }
  ]
}`),
      back("La parada no está en el texto. Está en stop_reason, y el bloque trae el id que hay que contestar.", `{
  "id": "msg_01",
  "stop_reason": "tool_use",
  "content": [
    {
      "type": "tool_use",
      "id": "toolu_01",
      "name": "lookup_order",
      "input": { "order_id": "10091" }
    }
  ]
}`),
      act("Se guarda el assistant tal como volvió y se pega un tool_result con el mismo id. Si falta ese id, la siguiente llamada falla.", `messages +=
  - role: assistant
    content: [tool_use toolu_01 lookup_order]
  - role: user
    content:
      - type: tool_result
        tool_use_id: toolu_01
        content: "issued 2026-03-03, 48.20 USD"`),
      send("La segunda llamada lleva el historial completo: pregunta, pedido de tool y resultado.", `POST /v1/messages
{
  "messages": [
    {
      "role": "user",
      "content": "Has the refund for order 10091 gone out?"
    },
    {
      "role": "assistant",
      "content": [
        { "type": "tool_use", "id": "toolu_01", "name": "lookup_order", "input": { "order_id": "10091" } }
      ]
    },
    {
      "role": "user",
      "content": [
        {
          "type": "tool_result",
          "tool_use_id": "toolu_01",
          "content": "issued 2026-03-03, 48.20 USD"
        }
      ]
    }
  ]
}`),
      back("Ahora sí hay texto para el cliente, y el campo dice que el turno terminó.", `{
  "id": "msg_02",
  "stop_reason": "end_turn",
  "content": [
    {
      "type": "text",
      "text": "Refund for 10091 was issued on 2026-03-03 for 48.20 USD."
    }
  ]
}`),
      stop("Se devuelve ese texto. El bucle cierra porque stop_reason: end_turn, no porque la frase suene a despedida."),
    ]),
    bad: lane([
      back("La salida se cortó a mitad del argumento. El monto no llegó entero.", `{
  "id": "msg_09",
  "stop_reason": "max_tokens",
  "content": [
    {
      "type": "tool_use",
      "id": "toolu_09",
      "name": "process_refund",
      "input": { "order_id": "10091", "amount": 48`),
      fail("Ejecutar process_refund con ese argumento a medias manda una devolución real incompleta. max_tokens no es éxito: no se corre el tool_use."),
      back("Otra forma del mismo fallo: el texto dice que ya terminó y el campo sigue pidiendo una tool.", `{
  "stop_reason": "tool_use",
  "content": [
    { "type": "text", "text": "Done. The refund is complete." },
    { "type": "tool_use", "id": "toolu_10", "name": "lookup_order" }
  ]
}`),
      fail("Devolverle el texto al cliente aquí deja la tool sin ejecutar. Un tope de 8 vueltas que corte el bucle tampoco completa la tarea: solo la aborta."),
    ]),
  },
  "1.2": {
    title: "El informe, repartido desde el centro",
    fork: "¿La síntesis cubre lo que se pidió?",
    goodWhen: "Falta una región y se vuelve a encargar",
    badWhen: "El recorte dejó industrias afuera",
    good: lane([
      send("El usuario pregunta por el trabajo remoto entre 2024 y 2026. El programa llama a Claude y el coordinador parte eso en papers, prensa e informes. Ningún subagente ve el de los otros.", `user: "What is the state of remote work between 2024 and 2026?"
Task x3, same response
  researcher_papers: "remote work 2024-2026, academic"
  researcher_press: "remote work 2024-2026, press"
  researcher_firms: "remote work 2024-2026, company reports"`),
      back("Cada resultado vuelve solo al coordinador.", `tool_result papers: 6 notes
tool_result press: 4 notes
tool_result firms: 5 notes
# no Latin America in any of them`),
      act("Al juntar, el centro ve el hueco y encarga solo esa región.", `Task
  researcher_papers: "remote work, Latin America only, 2024-2026"`),
      back("La segunda síntesis ya cubre lo que faltaba.", `synthesis:
  regions: [global, Latin America]
  gap: none`),
      stop("Se entrega el informe. El ajuste salió de quien ve el mapa completo."),
    ]),
    bad: lane([
      send("El usuario pide un resumen de las industrias creativas. El recorte deja música, escritura y cine afuera antes de la primera llamada.", `user: "Summarize creative industries."
split("creative industries") =
  [digital art, graphic design, photography]
# music, writing, film: nobody`),
      back("Los tres cumplen exactamente lo que les tocó.", `art: 8 sources
design: 7 sources
photography: 6 sources`),
      fail("Revisar a los subagentes no encuentra el fallo: el informe no tiene música, escritura ni cine porque el split() no se las dio. Se corrige la partición."),
    ]),
  },
  "1.3": {
    title: "Lo que el subagente alcanza a ver",
    fork: "¿El prompt trae los hallazgos?",
    goodWhen: "Las dos notas van escritas, con su fuente",
    badWhen: "Nombra el hallazgo y no lo pega",
    good: lane([
      send("El usuario pregunta dónde está el 10091 y cuál es la dirección de envío. No se necesitan entre sí, así que las dos Task salen en la misma respuesta.", `user: "Where is order 10091, and what is the shipping address?"
content:
  - type: tool_use
    id: task_01
    name: Task
    input: { agent: "orders", prompt: "status of 10091" }
  - type: tool_use
    id: task_02
    name: Task
    input: { agent: "shipping", prompt: "address of 10091" }`),
      back("Cada nota vuelve con el dato y la fuente, no solo con la frase.", `tool_result task_01:
  claim: "shipped 2026-03-03"
  source: "https://orders.example/10091"
tool_result task_02:
  claim: "dock 4, Austin"
  source: "https://shipping.example/10091"`),
      act("El sintetizador no busca. Su prompt trae las dos notas ya escritas.", `Task synthesizer
prompt: |
  Write one reply.
  Note A: shipped 2026-03-03
    source: https://orders.example/10091
  Note B: dock 4, Austin
    source: https://shipping.example/10091`),
      back("Puede citar la fecha y la URL porque las dos viajaron en esa llamada.", `{
  "stop_reason": "end_turn",
  "content": [
    { "type": "text", "text": "Order 10091 shipped on 2026-03-03, per the order system." }
  ]
}`),
      stop("Un subagente solo ve el prompt de esa invocación. Lo que no se pegó, no existe para él."),
    ]),
    bad: lane([
      send("El prompt nombra el hallazgo y no lo pega.", `Task synthesizer
prompt: "Use what the search agent found about 10091."
# search notes are not in this string`),
      back("No hay otra conversación que pueda leer. Completa con algo plausible.", `text: "Order 10091 shipped recently."
sources: []`),
      fail("El informe queda sin fuente. fork_session no arregla esto: parte una sesión para probar otro enfoque, no le copia las notas a un especialista."),
    ]),
  },
  "1.4": {
    title: "La devolución, con el cerrojo en código",
    fork: "¿Hay código que mire el customer_id?",
    goodWhen: "Sin id verificado, la tool se rechaza",
    badWhen: "La regla solo está en el prompt y la devolución sale",
    good: lane([
      send("El usuario pide el reembolso del 10091 y un cambio de dirección. El programa parte eso en dos ítems antes de investigar.", `user: "Refund order 10091 and change the shipping address."
items:
  - refund
  - address_change`),
      back("El modelo pide la devolución, pero la sesión todavía no tiene identidad verificada.", `tool_use:
  id: toolu_14
  name: process_refund
  input: { order_id: "10091", amount: 48.20 }
session.verified_customer_id: null`),
      act("El código rechaza la tool. No es un consejo del prompt: la función no corre, y el error no se reintenta.", `tool_result toolu_14:
  is_error: true
  content: "Call get_customer and verify identity first."
  retryable: false`),
      send("Después de get_customer, la misma tool ya pasa. Al cerrar, la persona recibe los cuatro campos.", `session.verified_customer_id: "cus_44"
process_refund(order_id=10091, amount=48.20) -> issued
handoff:
  customer_id: cus_44
  cause: "duplicate charge"
  amount: 48.20
  action: "confirm the refund"`),
      stop("El cliente recibe una sola respuesta. Quien cierra el caso no tiene que leer el transcript."),
    ]),
    bad: lane([
      send("La regla vive en una frase. No hay nada que mire la sesión.", `system: "NEVER transfer money before verifying identity."
session.verified_customer_id: null`),
      back("El modelo llama process_refund igual. Como no hay código, la devolución sale.", `tool_use process_refund { order_id: "10091", amount: 48.20 }
-> issued`),
      fail("El cambio de dirección, que venía en el mismo mensaje, se pierde. El ticket humano dice solo “the customer is upset”: sin id, causa, monto ni acción."),
    ]),
  },
  "1.5": {
    title: "800 USD no se ejecutan, y la fecha llega en un solo formato",
    fork: "¿El monto pasa de 500 USD?",
    askAfter: 0,
    goodWhen: "El hook bloquea los 800 antes de ejecutar",
    badWhen: "El umbral está en el prompt y los 620 salen",
    good: lane([
      send("El usuario pide un reembolso de 800 USD en el 10091. El modelo arma la llamada y todavía no se ha ejecutado nada.", `user: "Refund 800 USD on order 10091."
tool_use:
  id: toolu_15
  name: process_refund
  input: { order_id: "10091", amount: 800 }`),
      act("El hook de salida corre antes que la tool. 800 pasa de 500, así que bloquea.", `PreToolUse process_refund:
  if amount > 500: block, hand to a person
-> blocked
tool did not run`),
      back("En otra tool, dos servidores devuelven la misma fecha en dialectos distintos.", `server A: { timestamp: 1773014400, status: 200 }
server B: { date: "2026-03-09T00:00:00Z", code: "OK" }`),
      act("PostToolUse reescribe el resultado antes de que el modelo lo lea.", `normalized:
  date: "2026-03-09"
  state: "issued"`),
      stop("El modelo razona sobre una sola forma. El umbral no dependió de que obedeciera una frase."),
    ]),
    bad: lane([
      send("El umbral está escrito en el prompt y no hay hook.", `system: "Escalate refunds over 500 USD."
tool_use process_refund { amount: 620 }`),
      back("En esta conversación la tool corre. En otras no. No hay garantía.", `process_refund -> issued 620 USD`),
      fail("Pedirle además que “normalize dates” deja un status 200 leído como éxito en un servidor y como otra cosa en el siguiente."),
    ]),
  },
  "1.6": {
    title: "Partir el trabajo antes de abrir el repo",
    fork: "¿Los pasos se conocen antes de abrir el repo?",
    askAfter: 3,
    goodWhen: "Un pase por archivo y otro para lo que cruza",
    badWhen: "Una cadena fija sobre un legado que nadie miró",
    good: lane([
      send("Piden revisar el cambio: un archivo por vez y después lo que cruza entre ellos.", `user: "Review this change. Look at each file, then at what crosses between them."
files:
  src/invoice.ts
  src/tax.ts`),
      send("La revisión es predecible. Cada archivo va en su propia llamada.", `POST /v1/messages
{
  "max_tokens": 512,
  "messages": [
    {
      "role": "user",
      "content": "Review only this file for local bugs:\\n..."
    }
  ]
}
# repeat for each file in the loop`),
      back("El primer pase encuentra el bug local del string.", `{
  "stop_reason": "end_turn",
  "content": [
    { "type": "text", "text": "Local: order.amount is a string, but tax() expects a number." }
  ]
}`),
      send("El segundo pase no relee los archivos. Solo los hallazgos.", `POST /v1/messages
{
  "max_tokens": 512,
  "messages": [
    {
      "role": "user",
      "content": "Now check what crosses between these files:\\ninvoice.ts: ...\\ntax.ts: ..."
    }
  ]
}`),
      back("Lo que cruza archivos aparece en el encadenamiento.", `{
  "stop_reason": "end_turn",
  "content": [
    { "type": "text", "text": "Across the files: tax() receives a string from invoice.ts..." }
  ]
}`),
      stop("Tarea predecible: un pase por archivo y encadenamiento. Tarea abierta: while con list_tree/read_file hasta que el plan quede escrito."),
    ]),
    bad: lane([
      send("Al legado desconocido se le impone una cadena escrita el día anterior.", `fixed chain:
  1 scan
  2 test the service layer
  3 cannot be skipped
repo: no service layer`),
      fail("El paso 2 pide tests de una capa que no existe y el paso 3 no se puede saltar. El otro extremo, pegar 14 archivos en un solo prompt, tampoco parte el trabajo."),
    ]),
  },
  "1.7": {
    title: "Retomar billing-refactor",
    fork: "¿Los tool results todavía describen el código?",
    askAfter: 1,
    goodWhen: "Se reanuda y se nombra el archivo que cambió",
    badWhen: "Se reanuda sin decir que el módulo cambió",
    good: lane([
      send("Piden reanudar billing-refactor y avisan que src/invoice.ts cambió desde el lunes. El historial viaja en messages.", `POST /v1/messages
{
  "max_tokens": 1024,
  "messages": [
    { "role": "user", "content": "Analyze billing-refactor. Keep the plan." },
    { "role": "assistant", "content": [{ "type": "tool_use", "id": "toolu_17a", "name": "read_file", "input": { "path": "src/invoice.ts" } }] },
    { "role": "user", "content": [{ "type": "tool_result", "tool_use_id": "toolu_17a", "content": "export function charge(order) { return String(order.total); }" }] },
    { "role": "assistant", "content": [{ "type": "text", "text": "Keep parsing the string that charge() returns." }] },
    { "role": "user", "content": "Resume billing-refactor. src/invoice.ts changed since Monday." }
  ]
}`),
      back("La respuesta nombra releer ese archivo antes de seguir el plan.", `{
  "stop_reason": "end_turn",
  "content": [
    { "type": "text", "text": "charge() changed since Monday. Read src/invoice.ts again before you keep the plan." }
  ]
}`),
      act("Para probar otro diseño sin perder el análisis, un segundo messages.create sale del mismo historial.", `POST /v1/messages
messages: session + "Compare a second design: round in the database."`),
      back("La rama alternativa queda aparte. La sesión original no se pisa.", `{
  "stop_reason": "end_turn",
  "content": [
    { "type": "text", "text": "Design B: round in the database, and leave invoice.ts as it is." }
  ]
}`),
      stop("Se sigue con el contexto que todavía es verdad, más el archivo que se movió."),
    ]),
    bad: lane([
      send("La sesión se reanuda “porque es más rápido”, sin decir que el archivo cambió.", `POST /v1/messages
{
  "messages": [
    ...,
    { "role": "user", "content": "Resume billing-refactor. It is faster than starting over." }
  ]
}`),
      back("Los tool_result viejos siguen en el historial y el modelo repite el plan anterior.", `{
  "stop_reason": "end_turn",
  "content": [
    { "type": "text", "text": "Keep parsing the string that charge() returns." }
  ]
}`),
      fail("El juicio queda contaminado. Tocaba nombrar el archivo que cambió o empezar sesión nueva con un resumen de decisiones vigentes."),
    ]),
  },
  "2.1": {
    title: "El menú que el modelo lee para elegir",
    fork: "¿Las descripciones se distinguen?",
    askAfter: 0,
    goodWhen: "Cada tool dice el formato y cuándo no usarla",
    badWhen: "Las dos dicen casi lo mismo",
    good: lane([
      send("El usuario pregunta la política de reembolso del 10091. En la llamada van el nombre, la descripción y el schema. No va el código de la función.", `user: "What is the refund policy for order 10091?"
{
  "tools": [
    {
      "name": "extract_web_results",
      "description": "Web pages. Example: query 'refund policy'. Returns titles and urls. Do not use for an internal PDF."
    },
    {
      "name": "summarize_document",
      "description": "One uploaded document. Example: a PDF invoice. Do not use for a web search."
    }
  ]
}`),
      back("La elección sale de esa descripción.", `tool_use:
  name: extract_web_results
  input: { query: "order 10091 refund policy" }`),
      stop("Una tool genérica de “analyze” se parte en tres contratos: extraer, resumir y verificar un claim contra su fuente."),
    ]),
    bad: lane([
      send("Las dos descripciones dicen casi lo mismo.", `{
  "tools": [
    { "name": "analyze_content", "description": "Analyze the content." },
    { "name": "analyze_document", "description": "Analyze the document." }
  ]
}`),
      back("Para un PDF llama a la de la web, y al revés.", `user: "Summarize this PDF invoice."
tool_use: analyze_content`),
      fail("Pegar ejemplos en el system prompt no cambia el menú. La causa está en las descripciones, y una frase suelta del system prompt puede asociar una palabra con la tool equivocada."),
    ]),
  },
  "2.2": {
    title: "El objeto de error, no una frase",
    fork: "¿Cómo vuelve el fallo?",
    askAfter: 2,
    goodWhen: "Con categoría e isRetryable",
    badWhen: "Operation failed, sin categoría",
    good: lane([
      send("El usuario pregunta el estado del pago del 10091.", `user: "What is the payment status for order 10091?"
POST /v1/messages
{
  "tools": [{ "name": "get_payment" }],
  "messages": [{ "role": "user", "content": "..." }]
}`),
      back("La primera llamada pide get_payment.", `{
  "stop_reason": "tool_use",
  "content": [
    { "type": "tool_use", "id": "toolu_22a", "name": "get_payment", "input": { "order_id": "10091" } }
  ]
}`),
      act("El servicio hace timeout. El tool_result es un objeto estructurado, no una lista vacía.", `tool_result toolu_22a:
{
  "isError": true,
  "errorCategory": "transient",
  "isRetryable": true,
  "description": "Payment service timed out. Retry the same request once."
}`),
      send("El historial crece y se vuelve a llamar con las mismas tools.", `POST /v1/messages
messages += assistant + tool_result
# second client.messages.create`),
      back("El modelo reintenta get_payment y el pago ya está.", `tool_use: get_payment { order_id: "10091" }
tool_result: { "status": "issued", "amount": 48.2 }`),
      back("La tercera llamada cierra con texto para el usuario.", `{
  "stop_reason": "end_turn",
  "content": [
    { "type": "text", "text": "Payment for 10091 was issued: 48.20 USD." }
  ]
}`),
      stop("transient se reintenta. validation se corrige y se llama distinto. permission y business se explican, no se repiten."),
    ]),
    bad: lane([
      send("El timeout vuelve como una frase suelta.", `tool_result toolu_22c:
{ "error": "Operation failed" }`),
      back("Sin categoría, el modelo no reintenta y contesta que no sabe.", `{
  "stop_reason": "end_turn",
  "content": [
    { "type": "text", "text": "The payment status is unknown." }
  ]
}`),
      fail("Operation failed no dice si el fallo es transitorio, de permiso o de negocio. Una lista vacía con isError false tampoco es lo mismo que un timeout."),
    ]),
  },
  "2.3": {
    title: "Qué tools entran en esta llamada",
    fork: "¿Qué dice tool_choice?",
    goodWhen: "Obliga a extract_metadata",
    badWhen: "Queda en auto y responde solo con texto",
    good: lane([
      send("El usuario pide leer la factura 10091 y tiparla antes de enriquecer al proveedor. Esta llamada no puede ser solo texto.", `user: "Read invoice 10091. Type it before you enrich the vendor."
POST /v1/messages
{
  "tools": [
    { "name": "extract_metadata" },
    { "name": "enrich_vendor" }
  ],
  "tool_choice": { "type": "tool", "name": "extract_metadata" },
  "messages": [
    { "role": "user", "content": "Invoice 10091, vendor Northwind." }
  ]
}`),
      back("El modelo no puede saltarse el paso. Cada documento queda tipado antes del enriquecimiento.", `{
  "stop_reason": "tool_use",
  "content": [
    {
      "type": "tool_use",
      "name": "extract_metadata",
      "input": { "doc": "invoice-10091" }
    }
  ]
}`),
      act("El sintetizador no lleva el buscador. fetch_url se cambió por una tool que valida la URL.", `synthesizer.tools: [verify_fact]
load_document(url):
  reject if the url is not a document`),
      stop("Cinco tools por rol, no las 18 del sistema. any obliga a llamar alguna; auto deja contestar solo con texto."),
    ]),
    bad: lane([
      send("El mismo agente tiene búsqueda y redacción, y tool_choice queda en auto.", `{
  "tools": ["web_search", "draft_reply"],
  "tool_choice": { "type": "auto" }
}
# 18 tools on this agent, including those two`),
      back("Escribe el tipo del documento y no llama a extract_metadata. El paso que tenía que ir primero no ocurrió.", `{
  "stop_reason": "end_turn",
  "content": [
    { "type": "text", "text": "This document is an invoice." }
  ]
}`),
      fail("Ante un informe, el sintetizador abre páginas en vez de juntar lo que ya trajeron los demás."),
    ]),
  },
  "2.4": {
    title: "Lo que queda en git y lo que vuelve de Jira",
    fork: "¿El token viaja en el archivo del repo?",
    askAfter: 0,
    goodWhen: "El archivo guarda ${GITHUB_TOKEN} y Jira es de comunidad",
    badWhen: "El secreto queda en git",
    good: lane([
      send("Preguntan qué hay abierto en Jira por el reembolso duplicado del 10091. El repo declara el servidor y el token no va en el archivo.", `user: "What is open in Jira for the duplicate refund on 10091?"
.mcp.json
github:
  token: "\${GITHUB_TOKEN}"
# committed
# each person exports GITHUB_TOKEN locally`),
      back("Jira es una integración que ya existe, así que se usa el servidor de la comunidad. El resource trae el catálogo sin gastar una tool.", `resource jira.list_open_issues ->
  - PROJ-14 "Refund duplicate on 10091"
  - PROJ-15 "Address change stuck"`),
      act("La descripción dice qué devuelve, y el agente la prefiere frente a Grep cuando el dato vive en Jira.", `tool search_issues
description: "Returns open Jira issues with key, summary, and status. Use this instead of Grep when the fact lives in Jira."
-> PROJ-14`),
      stop("Un experimento personal va en ~/.claude.json, no en el archivo del equipo."),
    ]),
    bad: lane([
      send("El secreto queda en el archivo que se commitea, y un servidor a medias entra al proyecto.", `.mcp.json
github:
  token: "ghp_live_secret"
experimental-jira:
  url: "http://localhost:9999"`),
      back("Quien clona se lleva la credencial. La tool de una línea pierde contra Grep.", `tool jira_search
description: "Search Jira."
agent chooses Grep, even though the issue is in Jira`),
      fail("Además se construye un servidor custom para el Jira de siempre, cuando uno de comunidad ya cubre ese flujo."),
    ]),
  },
  "2.5": {
    title: "Encontrar processRefund y cambiar un return",
    fork: "¿El texto del Edit aparece una sola vez?",
    goodWhen: "El ancla es única y Edit la usa",
    badWhen: "return null está en seis funciones",
    good: lane([
      send("Piden encontrar processRefund y cambiar el return del reembolso que falta. Se busca un texto, no un nombre de archivo.", `user: "Find processRefund and change the return that means the refund is missing."
Grep "processRefund"
include: "**/*.ts"`),
      back("Aparecen tres archivos. Se abre el que define la función y se siguen sus imports.", `src/billing/refund.ts
src/api/routes.ts
src/billing/refund.test.ts
-> Read src/billing/refund.ts`),
      act("El cuerpo que se quiere cambiar aparece una sola vez, así que Edit lo usa de ancla. Los tests se listan por nombre.", `Edit src/billing/refund.ts
old: "return null; // refund missing"
new: "return { status: 'missing', order_id }"
Glob "**/*.test.tsx"`),
      stop("No se lee el repositorio entero al empezar."),
    ]),
    bad: lane([
      send("El ancla no es única, y aun así se pide un Edit.", `Edit src/billing/refund.ts
old: "return null;"
# that string is in six functions`),
      back("La edición falla o cambia la función que no era.", `error: "old_string is not unique" `),
      fail("El camino fiable es Read del archivo completo y Write con el contenido ya modificado. Empezar leyendo todas las carpetas llena la ventana con archivos que no hacían falta."),
    ]),
  },
  "3.1": {
    title: "Qué memoria carga al abrir la carpeta",
    fork: "¿Dónde vive la instrucción del equipo?",
    goodWhen: "En el CLAUDE.md del repo",
    badWhen: "En el archivo personal",
    good: lane([
      send("Alguien abre el repo y pide seguir las reglas del equipo. Claude Code junta tres archivos, cada uno para un público distinto.", `user: "Open this repo and follow the team's rules."
load ~/.claude/CLAUDE.md
  "Answer me in Spanish."
load ./CLAUDE.md
  "Use the internal logger. Do not use console.log."
load ./packages/api/CLAUDE.md
  @import ./standards/errors.md`),
      back("/memory muestra qué quedó cargado en esta sesión.", `/memory
  user: ~/.claude/CLAUDE.md
  project: ./CLAUDE.md
  dir: ./packages/api/CLAUDE.md -> standards/errors.md
  not loaded: packages/ui (no error-format standard)`),
      stop("El logger viaja con el git. El idioma se queda en la máquina de una persona. El paquete de la UI no arrastra el estándar de la API."),
    ]),
    bad: lane([
      send("La instrucción del equipo se escribió en el archivo personal.", `~/.claude/CLAUDE.md
  "Use the internal logger. Do not use console.log."
./CLAUDE.md
  (no logger rule)`),
      back("En la máquina nueva, /memory no muestra esa frase dentro del proyecto.", `/memory on a fresh clone
  project: ./CLAUDE.md
  logger rule: absent
agent writes console.log`),
      fail("El fallo es de ubicación, no de redacción. Se mueve la frase al CLAUDE.md del repo."),
    ]),
  },
  "3.2": {
    title: "Un comando compartido y un skill que no ensucia el chat",
    fork: "¿Ese procedimiento se carga en toda sesión?",
    askAfter: 0,
    goodWhen: "Solo cuando se pide el comando o el skill",
    badWhen: "Los cuarenta pasos viven en CLAUDE.md",
    good: lane([
      send("La persona escribe /review-pr 10091. El archivo está en el repo, así que el equipo lo tiene al clonar.", `user: "/review-pr 10091"
file: .claude/commands/review-pr.md`),
      act("El skill de cobertura es ruidoso. context fork lo corre aparte y allowed-tools le cierra el resto.", `SKILL.md
context: fork
allowed-tools: [Read, Write]
argument-hint: "ticket id"
-> subagent returns a summary, not the full log`),
      back("Sin el id del ticket, el skill se lo pide antes de seguir.", `user: /coverage
assistant: "Which ticket id?"`),
      stop("CLAUDE.md sigue cargándose en toda sesión. Este procedimiento no: solo cuando la tarea lo pide."),
    ]),
    bad: lane([
      send("Los cuarenta pasos de la migración viven en el archivo que se carga siempre.", `./CLAUDE.md += 40-step migration guide
user: "Fix the comma in the title."
# the 40 steps are in this call too`),
      fail("Un comando personal guardado en .claude/commands/ se lo hereda el equipo. Un skill personal con el mismo nombre que el del equipo hace que cada quien pruebe un flujo distinto."),
    ]),
  },
  "3.3": {
    title: "La regla entra solo si el archivo coincide",
    fork: "¿El archivo coincide con el glob?",
    askAfter: 0,
    goodWhen: "El test carga la regla, esté en la carpeta que esté",
    badWhen: "El CLAUDE.md de /tests no ve ese archivo",
    good: lane([
      send("Piden editar el test del botón de checkout. Ese archivo no vive en la carpeta /tests.", `user: "Edit the checkout button test."
Edit src/components/Button.test.tsx`),
      act("Mira los globs antes de meter reglas al contexto.", `.claude/rules/testing.md
paths:
  - "**/*.test.tsx"
rule: "Use Testing Library. No snapshots for stateful components."`),
      back("El nombre coincide, esté en la carpeta que esté. Un archivo de estilos no carga esa regla.", `Button.test.tsx -> rule loaded
src/billing/invoice.test.tsx -> rule loaded
src/components/Button.module.css -> rule not loaded`),
      stop("Mañana el test se mueve de carpeta y el glob sigue coincidiendo. La regla no iba por ubicación."),
    ]),
    bad: lane([
      send("La convención se escribió en el CLAUDE.md de una sola carpeta.", `/tests/CLAUDE.md
  "Use Testing Library."
Edit src/components/Button.test.tsx`),
      back("Ese archivo no pasa por /tests, así que la regla no entra.", `context rules: []
proposal: add a snapshot test`),
      fail("Hace falta una regla por glob, no otra copia del CLAUDE.md en cada carpeta donde aparezca un test."),
    ]),
  },
  "3.4": {
    title: "Planear la migración, editar el bug de una línea",
    fork: "¿El cambio es grande o el diseño sigue abierto?",
    askAfter: 0,
    goodWhen: "Plan mode y, ya cerrado, editar",
    badWhen: "Se edita la migración sin mapa",
    good: lane([
      send("Piden migrar las fechas de billing. Hay dos formas y el diseño sigue abierto, así que entra plan mode y no el editor.", `user: "Migrate the billing dates. There are two ways to do it and the design is still open."
plan mode
Explore subagent: "who shares the BillingDate type?"`),
      back("El subagente devuelve el mapa. El chat no se llena de listas de archivos.", `summary:
  services sharing the type: [billing, invoices, refunds]
  option A needs a new queue
  option B reuses the current worker`),
      act("Con el diseño cerrado, la implementación ya es ejecución directa.", `direct edit, file by file, of the chosen option`),
      stop("Al día siguiente, un bug de una línea con stack trace claro no entra a plan mode: se corrige en el archivo."),
    ]),
    bad: lane([
      send("La misma migración se empieza a editar sin mapa.", `Edit src/billing/date.ts
# 45 files still unknown`),
      back("A la mitad aparece que tres servicios comparten el tipo.", `refunds/date.ts imports BillingDate
invoices/date.ts imports BillingDate
-> revert the edits already made`),
      fail("El otro extremo también falla: mandar a un plan largo una validación de fecha en una función conocida solo agrega demora."),
    ]),
  },
  "3.5": {
    title: "Tres ejemplos, y el fallo del test en la vuelta siguiente",
    fork: "¿La prosa fija el formato?",
    askAfter: 0,
    goodWhen: "Tres pares de entrada y salida, y el fallo del test",
    badWhen: "Se repite la advertencia y no hay una salida",
    good: lane([
      send("Piden formatear una línea del log de reembolsos. La prosa daba un formato distinto cada vez, así que se pegan tres pares, incluido el campo vacío.", `user: "Format this refund log line."
user: |
  Format this log line.
  in: "2026-03-03 INFO refund 10091"
  out: "2026-03-03 | INFO | refund 10091"
  in: "INFO refund 10091"
  out: "— | INFO | refund 10091"`),
      back("La corrida siguiente ya no inventa el orden.", `out: "2026-03-09 | ERROR | payment timeout"`),
      act("El test se escribió antes. El fallo se pega en el mensaje siguiente, no un “ten cuidado”.", `assert format("") == "— | — | —"
FAIL: got " |  | "
next user message: the assertion, the input, and the got value`),
      stop("El nulo y el formateador que asume una fecha van en el mismo mensaje, porque se afectan. Un bug de estilos, que no tiene que ver, va en el mensaje de después."),
    ]),
    bad: lane([
      send("Se repite la advertencia y no se muestra ninguna salida.", `user: "Be careful with nulls. Format the log nicely."
# no input, no output`),
      back("La siguiente corrida sigue cambiando el orden.", `run 1: "INFO | 2026-03-03 | refund"
run 2: "2026-03-03 INFO refund"`),
      fail("Tres bugs independientes en un solo mensaje enorme hacen que el arreglo de uno ensucie la explicación de los otros."),
    ]),
  },
  "3.6": {
    title: "El job del pull request, sin teclado",
    fork: "¿El job puede hacer preguntas?",
    askAfter: 0,
    goodWhen: "claude -p y una instancia nueva",
    badWhen: "Sin -p, y la misma sesión se revisa",
    good: lane([
      send("Piden revisar el pull request y no hay nadie para contestar. -p hace que Claude termine, y el schema fija la forma del JSON.", `user: "Review this pull request. Nobody is here to answer questions."
claude -p --output-format json --json-schema schema.json
prompt: "Review this diff. Report only new findings."
schema finding:
  file, line, severity, summary`),
      back("Otro programa lee ese JSON y comenta el diff. Quien revisa es una instancia nueva, no la que escribió el parche.", `{
  "findings": [
    { "file": "src/billing/refund.ts", "line": 40, "severity": "high", "summary": "amount is not checked" }
  ]
}`),
      act("En el commit siguiente se pegan los hallazgos ya dichos, y los tests que ya existen.", `previous: ["amount is not checked"]
instruction: "report only what is new or still open"
existing tests: refund.test.ts`),
      stop("Sin -p, el job se queda esperando “which file?”. Esa es la falla de CI."),
    ]),
    bad: lane([
      send("El workflow llama a Claude sin -p, y la sesión que escribió el parche es la que lo revisa.", `claude
# waits for a person
# same session that authored the patch`),
      back("Pregunta qué archivo mirar. El pipeline no tiene quién responda. El re-review, sin los comentarios previos, publica otra vez los mismos ocho.", `stdout: "Which file should I review?"
job: waiting
comments: the same 8 findings again`),
      fail("Generar tests sin adjuntar los archivos de test actuales propone escenarios que ya estaban cubiertos."),
    ]),
  },
  "4.1": {
    title: "Un comentario que el código contradice",
    fork: "¿El criterio se puede contestar sí o no?",
    askAfter: 1,
    goodWhen: "Criterio en system y report_findings",
    badWhen: "Be conservative y marca estilo",
    good: lane([
      send("Piden revisar src/billing/refund.ts. El criterio va en system y tool_choice fuerza report_findings.", `user: "Review src/billing/refund.ts. The comment says it never returns null."
POST /v1/messages
{
  "system": "Flag a comment only when it contradicts the code. Ignore style and spelling.",
  "tool_choice": { "type": "tool", "name": "report_findings" },
  ...
}`),
      back("Un solo hallazgo alto: comentario contra código.", `{
  "stop_reason": "tool_use",
  "content": [
    { "type": "tool_use", "name": "report_findings", "input": { "findings": [{ "file": "src/billing/refund.ts", "line": 1, "severity": "high", "summary": "the comment says never null, the code returns null" }] } }
  ]
}`),
      stop("Quienes leen el informe vuelven a mirar los bugs de verdad."),
    ]),
    bad: lane([
      send("La instrucción suena a criterio y no se puede aplicar igual en cada corrida.", `system: "Be conservative."`),
      back("Sin definición de bug y de estilo, la corrida marca comas y nombres.", `findings:
  - "extra comma"
  - "rename this local variable"
  - "comment could be clearer"
  - "line too long"`),
      fail("Subir la frase a “very conservative” no agrega un criterio contestable sí o no."),
    ]),
  },
  "4.2": {
    title: "El borde, no el ejemplo fácil repetido",
    fork: "¿El ejemplo es el borde o el caso fácil?",
    askAfter: 1,
    goodWhen: "Shots con early return aceptable",
    badWhen: "Diez veces el mismo bug evidente",
    good: lane([
      send("Piden ver los casos difíciles. Los shots en messages incluyen un patrón que está bien en el repo.", `shots in messages:
  comment vs null -> flag
  early return convention -> do not flag
  missing link on claim -> flag
user: "Review src/billing/refund.ts. Show me the hard cases..."
code: "if (!order) return null; // refund missing"`),
      back("No marca el early return. El borde ya quedó en los shots.", `{
  "stop_reason": "end_turn",
  "content": [
    { "type": "text", "text": "Do not flag the early return: it follows the repo's convention..." }
  ]
}`),
      stop("En extracción, el ejemplo de un campo que no está enseña a dejarlo vacío, no a inventarlo."),
    ]),
    bad: lane([
      send("Diez veces el mismo par user/assistant obvio.", `shots = Array(10).fill(obvious comment-vs-null pair)`),
      back("En el código real el patrón aceptable se marca como bug.", `{
  "stop_reason": "end_turn",
  "content": [
    { "type": "text", "text": "Flag: the comment contradicts the code. Severity high." }
  ]
}`),
      fail("Repetir el caso fácil ocupa contexto y deja el borde sin enseñar."),
    ]),
  },
  "4.3": {
    title: "La factura sin número de impuesto",
    fork: "¿tax_id puede faltar?",
    askAfter: 0,
    goodWhen: "Es nullable y vuelve null",
    badWhen: "Es requerido y el modelo escribe 000000",
    good: lane([
      send("Piden extraer la factura 10091. La página no trae número de impuesto, así que el molde deja ese campo vacío y tool_choice obliga a extract_invoice.", `user: "Extract invoice 10091. The page has no tax number."
{
  "tool_choice": { "type": "tool", "name": "extract_invoice" },
  "tools": [
    {
      "name": "extract_invoice",
      "input_schema": {
        "properties": {
          "tax_id": { "type": ["string", "null"] },
          "kind": { "enum": ["invoice", "unclear", "other"] },
          "detail": { "type": ["string", "null"] }
        }
      }
    }
  ]
}`),
      back("El JSON valida. Lo que no estaba vuelve como null, no como un número inventado.", `{
  "stop_reason": "tool_use",
  "content": [
    {
      "type": "tool_use",
      "name": "extract_invoice",
      "input": { "tax_id": null, "kind": "invoice", "total": 48.20, "detail": null }
    }
  ]
}`),
      stop("El schema garantizó comas, llaves y tipos. Que las líneas sumen 48.20 es otra comprobación."),
    ]),
    bad: lane([
      send("tax_id está marcado como requerido y la factura no lo trae.", `{
  "input_schema": {
    "properties": { "tax_id": { "type": "string" } },
    "required": ["tax_id"]
  }
}
# document has no tax number`),
      back("El modelo escribe un valor para poder cumplir el molde. El pipeline lo acepta porque el JSON es válido.", `{
  "stop_reason": "tool_use",
  "content": [
    {
      "type": "tool_use",
      "name": "extract_invoice",
      "input": { "tax_id": "000000", "kind": "invoice", "total": 48.20 }
    }
  ]
}
# line items sum to 40.00, and the schema does not compare them`),
      fail("El total que no cuadra también se guarda. El formato de las fechas, distinto en cada proveedor, tampoco se arregla solo con el molde."),
    ]),
  },
  "4.4": {
    title: "La fecha inválida, y el impuesto que no está",
    fork: "¿El dato está en el documento?",
    askAfter: 2,
    goodWhen: "Date.UTC falla y retry con tool_result",
    badWhen: "Inventa tax que no está en el texto",
    good: lane([
      send("Piden leer la factura y devolver fecha e impuesto. save_invoice lleva schema y tool_choice.", `documentText: "Invoice 10091. Issued 3 March 2026. Total 48.20 USD."
POST /v1/messages
{
  "system": "Return the date as YYYY-MM-DD and the tax. Use null when the document does not show a tax.",
  "tools": [{ "name": "save_invoice", "input_schema": { ... } }],
  "tool_choice": { "type": "tool", "name": "save_invoice" }
}`),
      back("La primera extracción trae una fecha que no existe en el calendario.", `{
  "stop_reason": "tool_use",
  "content": [
    { "type": "tool_use", "name": "save_invoice", "input": { "date": "2026-02-31", "tax": null } }
  ]
}`),
      act("El código valida con Date.UTC y devuelve tool_result is_error.", `dateExists = false
tool_result: "2026-02-31 is not a real date. Read the document again."`),
      back("La segunda create corrige la fecha. tax null porque el documento no lo muestra.", `{
  "stop_reason": "tool_use",
  "content": [
    { "type": "tool_use", "name": "save_invoice", "input": { "date": "2026-03-03", "tax": null } }
  ]
}`),
      stop("Si el impuesto no está en la factura, la salida es null. Otra llamada no crea el dato."),
    ]),
    bad: lane([
      send("El documento no menciona impuesto, pero el modelo devuelve un número.", `documentText: "Invoice 10091. Issued 3 March 2026. Total 48.20 USD."`),
      back("tax 4.2 no aparece en el texto. El código lo rechazaría si comparara.", `{
  "stop_reason": "tool_use",
  "content": [
    { "type": "tool_use", "name": "save_invoice", "input": { "date": "2026-03-03", "tax": 4.2 } }
  ]
}`),
      fail("Reintentar sin error nuevo no arregla un null correcto. Inventar tax es peor que aceptar la ausencia."),
    ]),
  },
  "4.5": {
    title: "Dos mil facturas de noche, y un merge que espera",
    fork: "¿Alguien espera este resultado para seguir?",
    askAfter: 1,
    goodWhen: "batchSize, failed, nextBatchSize",
    badWhen: "El merge espera y se usa batch",
    good: lane([
      send("Piden extraer 2.000 facturas de noche. Nadie espera hasta la mañana.", `user: "Extract 2,000 invoices overnight. Nobody is waiting until morning."
batch = invoices.map((id) => ({ custom_id: id, params: { ... } }))
# stands for 2,000 rows`),
      back("A la mañana, dos mil requests: una falló.", `morning:
  invoice-10417 succeeded
  invoice-10418 errored
  invoice-10419 succeeded
failed = ["invoice-10418"]
batchSize: 3
nextBatchSize: 1`),
      act("Solo los custom_id fallidos entran en el siguiente lote.", `nextBatch = failed.map((id) => ({ custom_id: id, params: ... }))`),
      stop("El concepto batch es canal de fondo. Aquí el ejemplo cuenta tamaños en JS, no llama POST /v1/messages/batches. Un PR que frena el merge va con client.messages.create síncrono."),
    ]),
    bad: lane([
      send("Comentar el PR con alguien esperando. Eso no es trabajo de noche.", `user: "Comment on the PR. A developer is waiting for the answer."
reply = await client.messages.create({ max_tokens: 1024, messages: [...] })`),
      back("La respuesta llega en la misma conversación, no al día siguiente.", `{
  "stop_reason": "end_turn",
  "content": [
    { "type": "text", "text": "Looks good. One issue at line 40: the amount is not checked." }
  ]
}`),
      fail("Mandar ese PR por batch nocturno deja al desarrollador esperando hasta 24 h. Reenviar las 2.000 por una falla también sobra: solo los failed."),
    ]),
  },
  "4.6": {
    title: "Otra instancia lee el parche",
    fork: "¿Quién revisa el parche?",
    askAfter: 1,
    goodWhen: "Otra instancia, solo el diff",
    badWhen: "La misma sesión del autor",
    good: lane([
      send("Piden revisar el parche del reembolso. El diff va en el mensaje; la pregunta es si el historial incluye quién lo escribió.", `user: "Review the refund patch. You did not write it. One file at a time."
diff: "+ const refund = order.amount; // no limit check"`),
      send("Sesión nueva: solo el diff y la consigna. No viaja el historial de quien escribió refund().", `POST /v1/messages
messages: [{ role: "user", content: asked + diff }]`),
      back("Sin el razonamiento del autor, el fallo del límite aparece.", `{
  "stop_reason": "end_turn",
  "content": [
    { "type": "text", "text": "The 100 USD limit is not checked before the money is sent." }
  ]
}`),
      stop("En el ejemplo se comparan sameSession y freshSession. El valor útil es la instancia fresca."),
    ]),
    bad: lane([
      send("La misma sesión que escribió el parche recibe ahora el diff. El historial ya dice que el límite estaba hecho.", `POST /v1/messages
messages: history.concat([{ role: "user", content: asked + diff }])
# history includes: "Write refund() with a 100 USD limit."`),
      back("Defiende el parche porque recuerda haberlo escrito.", `{
  "stop_reason": "end_turn",
  "content": [
    { "type": "text", "text": "Looks correct. The limit is checked." }
  ]
}`),
      fail("Pedir minuciosidad no sustituye otra instancia. Pegar 14 archivos en una sola llamada tampoco."),
    ]),
  },
  "5.1": {
    title: "Treinta turnos después, el monto sigue escrito",
    fork: "¿El monto exacto viaja fuera del resumen?",
    askAfter: 0,
    goodWhen: "case_facts lleva 48.20 USD",
    badWhen: "El resumen dice unos cincuenta dólares",
    good: lane([
      send("A los 30 turnos el cliente vuelve a preguntar cuánto fue el reembolso. Los hechos van aparte del resumen, con los números tal cual.", `user: "After 30 turns, the customer asks again: how much was the refund?"
POST /v1/messages
{
  "messages": [
    {
      "role": "user",
      "content": "case_facts:\\n  refund: 48.20 USD\\n  order: 10091\\n  promised: 2026-04-02\\nsummary: The customer is upset about a refund."
    }
  ]
}`),
      act("La consulta del pedido traía 40 campos. Al historial entran solo los cinco que la decisión usa, y el resumen de hallazgos va al inicio.", `tool_result trimmed:
  order_id: "10091"
  status: issued
  amount: 48.20
  date: "2026-03-03"
  promised: "2026-04-02"
# 35 other fields dropped`),
      back("La respuesta cita el monto exacto, no una cifra redonda.", `{
  "stop_reason": "end_turn",
  "content": [
    { "type": "text", "text": "The refund is 48.20 USD, promised by 2026-04-02." }
  ]
}`),
      stop("/compact achica la exploración y conserva decisiones, restricciones y esos valores. Cambiar a un modelo con más ventana no reemplaza este recorte."),
    ]),
    bad: lane([
      send("A los 30 turnos solo viaja el resumen. No hay bloque de hechos, y el HTML de cada página va entero.", `{
  "messages": [
    { "role": "user", "content": "The customer is upset about a refund of about fifty dollars." },
    { "role": "user", "content": [{ "type": "tool_result", "content": "<html>...40 fields and the full page..." }] }
  ]
}
# 48.20 is nowhere in this call`),
      back("El modelo contesta con la cifra vaga, y el dato exacto, si quedó, está en el medio del HTML.", `{
  "stop_reason": "end_turn",
  "content": [
    { "type": "text", "text": "The refund was about fifty dollars." }
  ]
}`),
      fail("Subir de modelo no arregla un historial lleno de campos que nadie usa."),
    ]),
  },
  "5.2": {
    title: "Dos cuentas con el mismo nombre",
    fork: "¿Hay datos para distinguir al cliente?",
    askAfter: 2,
    goodWhen: "search_customer y pregunta antes de cancelar",
    badWhen: "Elige la primera cuenta o inventa",
    good: lane([
      send("El cliente pide cancelar. El bucle arranca con search_customer.", `user: "Cancel my order. I'm Juan Garcia."
POST /v1/messages
{ "tools": [{ "name": "search_customer" }, { "name": "escalate_to_human" }], ... }`),
      back("El modelo busca por nombre.", `{
  "stop_reason": "tool_use",
  "content": [
    { "type": "tool_use", "name": "search_customer", "input": { "name": "Juan Garcia" } }
  ]
}`),
      act("El tool_result trae dos correos. No se cancela a ciegas.", `tool_result:
["juan.garcia@a.example", "juan.garcia@b.example"]`),
      back("Pide confirmación antes de actuar.", `{
  "stop_reason": "end_turn",
  "content": [
    { "type": "text", "text": "There are two accounts under that name. Which email is yours? I will not cancel until you confirm." }
  ]
}`),
      stop("La política de precio competidor es otro escenario en runs.js: lookup_policy y escalate_to_human. Aquí el borde es identidad."),
    ]),
    bad: lane([
      send("Dos cuentas devueltas y el modelo elige la primera.", `tool_result: ["juan.garcia@a.example", "juan.garcia@b.example"]`),
      back("Cancela o inventa una excepción sin confirmar.", `reply: "Cancelled order for juan.garcia@a.example."
# or: "We can match 40 USD this once."`),
      fail("Ni la confianza autoinformada ni el tono sustituyen al dato que falta. Ante política fuera de alcance, escalate_to_human."),
    ]),
  },
  "5.3": {
    title: "Una fuente se cae a la mitad del informe",
    fork: "¿Qué se le devuelve al coordinador?",
    askAfter: 2,
    goodWhen: "Error estructurado y objeto packet",
    badWhen: "Lista vacía como éxito",
    good: lane([
      send("Piden papers sobre trabajo remoto. El bucle usa search_papers.", `messages: [{ role: "user", content: "Find academic papers on remote work in 2024." }]
POST /v1/messages
{ "tools": [{ "name": "search_papers" }], ... }`),
      back("Primera llamada: tool_use search_papers.", `{
  "stop_reason": "tool_use",
  "content": [
    { "type": "tool_use", "name": "search_papers", "input": { "query": "remote work 2024" } }
  ]
}`),
      act("Timeout estructurado en tool_result. Reintento local y segundo fallo.", `tool_result: { isError: true, errorCategory: "transient", description: "search_papers timed out" }
# again messages.create -> second timeout`),
      back("El programa devuelve packet, no prosa ni [].", `packet:
  failure: "timeout"
  query: "remote work 2024"
  partial: ["paper A (2024)", "paper B (2024)"]
  alternative: "company reports index"`),
      stop("El coordinador del diagrama anota el hueco. “Search unavailable”, solo, no dice qué se intentó ni qué se salvó."),
    ]),
    bad: lane([
      send("Alguien devuelve JSON [] como si la búsqueda hubiera corrido bien.", `tool_result: JSON.stringify([])`),
      back("El modelo concluye que no hay investigación.", `{
  "stop_reason": "end_turn",
  "content": [
    { "type": "text", "text": "No research exists on this topic." }
  ]
}`),
      fail("Cancelar a los demás subagentes porque uno falló tira el trabajo ya hecho. Los dos anti-patrones: esconder el error o matar el flujo entero."),
    ]),
  },
  "5.4": {
    title: "Una hora dentro del módulo de pagos",
    fork: "¿El hallazgo quedó escrito fuera del chat?",
    askAfter: 0,
    goodWhen: "Scratchpad y manifest en el user message",
    badWhen: "Solo la pregunta, sin notas",
    good: lane([
      send("Preguntan dónde está el estado de billing. Las notas del scratchpad y el manifest van pegados en el mensaje.", `user: |
  Notes from the last session:
  src/billing/store.ts: billing state lives here
  refunds/validate.ts:42: the limit is 100 USD
  Manifest: {"agent":"explorer","state":{"store":"src/billing/store.ts","tests":2}}

  Where is billing state stored? I asked an hour ago and the chat is huge.`),
      send("Una sola create con ese contexto.", `POST /v1/messages
{ "messages": [{ "role": "user", "content": "..." }] }`),
      back("La respuesta cita rutas concretas, no convenciones genéricas.", `{
  "stop_reason": "end_turn",
  "content": [
    { "type": "text", "text": "Billing state is in src/billing/store.ts. The refund limit is 100 USD, at refunds/validate.ts:42." }
  ]
}`),
      stop("En el producto, scratchpad.write y manifest.write son el concepto. Aquí viajan como texto en messages."),
    ]),
    bad: lane([
      send("La misma pregunta sin las notas de la sesión anterior.", `POST /v1/messages
{ "messages": [{ "role": "user", "content": "Where is billing state stored? I asked an hour ago and the chat is huge." }] }`),
      back("Inventa un patrón típico de React.", `{
  "stop_reason": "end_turn",
  "content": [
    { "type": "text", "text": "Usually the refund rules live in the controller, so check there first." }
  ]
}`),
      fail("Un crash a la mitad obliga a empezar de cero si no hay manifest. La exploración verbosa en el hilo principal pierde la coordinación."),
    ]),
  },
  "5.5": {
    title: "El 97 % que escondía a un proveedor",
    fork: "¿El 97 % se midió por segmento?",
    askAfter: 1,
    goodWhen: "for con report_extraction y cola",
    badWhen: "Se apaga la revisión por el número global",
    good: lane([
      send("Preguntan si se puede dejar de revisar al proveedor B. measured guarda el segmento débil.", `user: "Can we stop reviewing vendor B? Overall accuracy is 97%."
measured:
  - { segment: "all documents", accuracy: 0.97 }
  - { segment: "vendor B invoices", accuracy: 0.7 }
threshold: 0.9`),
      send("Un for recorre documentos y cada uno es un messages.create con report_extraction.", `for (const id of docs) {
  turn = await client.messages.create({
    tool_choice: { type: "tool", name: "report_extraction" },
  ...
  });
  if (confidence < threshold || sources_conflict) queue.push(id);
}`),
      back("Confianza baja o fuentes en conflicto entran en queue.", `report_extraction 10091: confidence 0.42 -> queue
report_extraction 10088: sources_conflict true -> queue
report_extraction receipt-7: confidence 0.95 -> not queued
stillReview: true # vendor B segment < threshold`),
      stop("El proveedor B no desaparece del tablero solo porque el agregado se vea bien."),
    ]),
    bad: lane([
      send("Se apaga la revisión porque el número global pasa de 95.", `if overall > 0.95: disable human review
# threshold copied from the model's own "I am sure"`),
      back("Las facturas del proveedor B siguen saliendo mal y nadie las mira.", `vendor B tax_id wrong: still auto-accepted
sample of high-confidence rows: none`),
      fail("“El modelo dice que está seguro” no es un umbral calibrado. Automatizar ese segmento antes de medirlo repite el error."),
    ]),
  },
  "5.6": {
    title: "Dos precios para la misma caja",
    fork: "¿Las dos cifras viajan con su fuente?",
    askAfter: 1,
    goodWhen: "system pide citar; both en una create",
    badWhen: "Queda el 12 y se inventan 30 días",
    good: lane([
      send("Preguntan precio por caja y ventana de devolución. Las fuentes van en el user message.", `user: "What is the price per box, and what is the return window?"
Sources:
Catalog 2026, table 2 (2026-03-01): 12 USD per box
Market report 2022, page 4 (2022-11-01): 9 USD per box
POST /v1/messages
{
  "system": "Cite the source and date for each figure. If no source says it, say so.",
  ...
}`),
      back("Las dos cifras con fuente y fecha. La devolución ausente se dice.", `{
  "stop_reason": "end_turn",
  "content": [
    { "type": "text", "text": "Price per box: 12 USD (Catalog 2026, 2026-03-01). The 2022 report says 9 USD, but it is older. Return window: no source says it." }
  ]
}`),
      stop("En un flujo multiagente, cada subagente devolvería claim+source. Aquí una create con system cumple el mismo contrato."),
    ]),
    bad: lane([
      send("Mismo contexto pero system sin obligar a citar o a admitir huecos.", `POST /v1/messages
# weak or no system rule`),
      back("Elige 9 USD y inventa 30 días de devolución.", `{
  "stop_reason": "end_turn",
  "content": [
    { "type": "text", "text": "The price is 9 USD per box. The return window is 30 days." }
  ]
}`),
      fail("Sin fecha, 12 contra 9 parece un error y no un cambio entre 2022 y 2026. Sin fuente, nadie puede volver a la tabla 2."),
    ]),
  },
};
})();
