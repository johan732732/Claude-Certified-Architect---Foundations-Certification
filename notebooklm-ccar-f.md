# Plan de estudio CCAR-F para NotebookLM

Este archivo es la instrucción de trabajo. No lo resumas. Síguelo. El objetivo es aprobar **Claude Certified Architect – Foundations (CCAR-F)**, no recorrer documentación.

Antes de escribir, abre cada URL de este archivo. Si una falla o vuelve vacía, dilo y sigue. No inventes citas ni métodos del SDK que no estén en las fuentes.

## El examen

- 60 ítems, 120 minutos.
- 4 escenarios al azar de un banco de 6.
- Opción múltiple y varias respuestas. Cada ítem dice cuántas marcar.
- Escala 100–1000. Se aprueba con 720. Es un estándar fijo, no una curva.
- El informe muestra el porcentaje por dominio. Solo el puntaje total decide.
- Las preguntas del examen están en inglés.
- Pesos: D1 27 %, D3 20 %, D4 20 %, D2 18 %, D5 15 %. Genera el material en ese orden: D1, D3, D4, D2, D5.

## Autoridad, en este orden

1. El PDF de la Exam Guide manda sobre todo lo demás.
2. La logística oficial (política, términos, Pearson) manda para cancelar, identificarse y reintentar. Si Pearson publica un plazo distinto al de la guía, usa el de Pearson para no perder la tarifa.
3. Las lecciones de AI Cert Guides y la guía hecha con Cursor son material de estudio. Hay que validarlas contra el PDF.
4. El video y el repositorio de código sirven para entender el mecanismo y ver código que corre. Si chocan con el PDF, gana el PDF.
5. Las docs de producto cierran huecos. Si el producto de hoy y la guía no dicen lo mismo, la respuesta de examen es la de la guía, más una línea: «El producto hoy: …».

La guía vigente es la **versión 1.1, noviembre 2026**. No hay reedición del 7 de diciembre para CCAR-F. Frente a la 1.0 de julio 2026, la 1.1 cambia registro, identificación y soporte. AI Cert Guides y la guía de Cursor están alineadas a la 1.0: el temario se estudia como lo dice el PDF 1.1.

## 1. PDF de la guía

Léelo entero: portada, dominios, 30 tareas, 6 escenarios, apéndice in-scope y out-of-scope, control de documento.

https://cc.sj-cdn.net/instructor/6nizmqk8tpzpfjvt6qmmav7rh/public/1794946250/Claude_Certified_Architect_-_Foundations_Exam_Guide.pdf

## 2. Logística

https://everpath-course-content.s3-accelerate.amazonaws.com/instructor/34hhd92iyp94a0gtbr15cy5jk/public/1782870704/Anthropic+Certification+Exam+Policy.pdf

https://everpath-course-content.s3-accelerate.amazonaws.com/instructor/34hhd92iyp94a0gtbr15cy5jk/public/1782870634/Certification+Terms+and+Conditions.pdf

https://everpath-course-content.s3-accelerate.amazonaws.com/instructor/6nizmqk8tpzpfjvt6qmmav7rh/public/1783542947/Claude+Certification+Program+-+Exam+Registration+Guide.pdf

https://www.pearsonvue.com/us/en/anthropic.html

https://anthropic-partners.skilljar.com/page/policies-certifications

https://anthropic-partners.skilljar.com/claude-certified-architect-foundations-certification

## 3. Lecciones de AI Cert Guides

Una URL por tarea. El índice no contiene el texto de la lección: abre cada enlace. De cada lección quédate con «In the exam», «Exam Trap» y el escenario. Las cajas «Current state» describen el producto de hoy; en el examen se responde como la guía.

Índice: https://aicertguides.com/learn

### Dominio 1 — Agentic Architecture & Orchestration (27 %)

- 1.1 https://aicertguides.com/learn/1-agentic-architecture/1-1-agentic-loops
- 1.2 https://aicertguides.com/learn/1-agentic-architecture/1-2-orchestration-patterns
- 1.3 https://aicertguides.com/learn/1-agentic-architecture/1-3-subagent-invocation-context
- 1.4 https://aicertguides.com/learn/1-agentic-architecture/1-4-workflow-enforcement-handoff
- 1.5 https://aicertguides.com/learn/1-agentic-architecture/1-5-agent-sdk-hooks
- 1.6 https://aicertguides.com/learn/1-agentic-architecture/1-6-task-decomposition
- 1.7 https://aicertguides.com/learn/1-agentic-architecture/1-7-session-state-resumption

### Dominio 2 — Tool Design & MCP Integration (18 %)

- 2.1 https://aicertguides.com/learn/2-tool-design-mcp/2-1-tool-schema-design
- 2.2 https://aicertguides.com/learn/2-tool-design-mcp/2-2-structured-error-responses
- 2.3 https://aicertguides.com/learn/2-tool-design-mcp/2-3-tool-distribution-choice
- 2.4 https://aicertguides.com/learn/2-tool-design-mcp/2-4-mcp-server-integration
- 2.5 https://aicertguides.com/learn/2-tool-design-mcp/2-5-built-in-tools

### Dominio 3 — Claude Code Configuration & Workflows (20 %)

- 3.1 https://aicertguides.com/learn/3-claude-code-config/3-1-claude-md-hierarchy
- 3.2 https://aicertguides.com/learn/3-claude-code-config/3-2-slash-commands-skills
- 3.3 https://aicertguides.com/learn/3-claude-code-config/3-3-path-specific-rules
- 3.4 https://aicertguides.com/learn/3-claude-code-config/3-4-plan-mode-execution
- 3.5 https://aicertguides.com/learn/3-claude-code-config/3-5-iterative-refinement
- 3.6 https://aicertguides.com/learn/3-claude-code-config/3-6-cicd-integration

### Dominio 4 — Prompt Engineering & Structured Output (20 %)

- 4.1 https://aicertguides.com/learn/4-prompt-engineering/4-1-system-prompts
- 4.2 https://aicertguides.com/learn/4-prompt-engineering/4-2-few-shot-prompting
- 4.3 https://aicertguides.com/learn/4-prompt-engineering/4-3-structured-output
- 4.4 https://aicertguides.com/learn/4-prompt-engineering/4-4-validation-retry-loops
- 4.5 https://aicertguides.com/learn/4-prompt-engineering/4-5-batch-processing
- 4.6 https://aicertguides.com/learn/4-prompt-engineering/4-6-multi-pass-review

### Dominio 5 — Context Management & Reliability (15 %)

- 5.1 https://aicertguides.com/learn/5-context-management/5-1-context-window-management
- 5.2 https://aicertguides.com/learn/5-context-management/5-2-escalation-ambiguity
- 5.3 https://aicertguides.com/learn/5-context-management/5-3-error-propagation
- 5.4 https://aicertguides.com/learn/5-context-management/5-4-codebase-exploration
- 5.5 https://aicertguides.com/learn/5-context-management/5-5-human-review-calibration
- 5.6 https://aicertguides.com/learn/5-context-management/5-6-information-provenance

Referencia rápida y glosario:

- https://aicertguides.com/quick-reference
- https://aicertguides.com/quick-reference/domain-1
- https://aicertguides.com/quick-reference/domain-2
- https://aicertguides.com/quick-reference/domain-3
- https://aicertguides.com/quick-reference/domain-4
- https://aicertguides.com/quick-reference/domain-5
- https://aicertguides.com/glossary

## 4. Guía hecha con Cursor

La generó el candidato con Cursor. No es material oficial. Úsala para distinciones y práctica, y contrástala con el PDF. Si una ruta con `#` vuelve vacía, lee los `.js`, que son los que traen el texto.

- https://johan732732.github.io/Claude-Certified-Architect---Foundations-Certification/#/inicio
- https://johan732732.github.io/Claude-Certified-Architect---Foundations-Certification/#/distinciones
- https://johan732732.github.io/Claude-Certified-Architect---Foundations-Certification/#/fuera
- https://johan732732.github.io/Claude-Certified-Architect---Foundations-Certification/#/logistica
- https://johan732732.github.io/Claude-Certified-Architect---Foundations-Certification/content/es/lessons.js
- https://johan732732.github.io/Claude-Certified-Architect---Foundations-Certification/content/es/meta.js
- https://johan732732.github.io/Claude-Certified-Architect---Foundations-Certification/content/es/cards.js

## 5. Video

Curso de freeCodeCamp / ExamPro, agosto 2026, unas 13 horas. Léelo por los subtítulos. Sirve para el mecanismo.

https://www.youtube.com/watch?v=reDRM0tqhNs

- 00:47:36 bucle agéntico
- 01:52:53 orquestación multiagente
- 04:15:46 patrones avanzados
- 06:47:52 sesiones, contexto y estado
- 07:31:50 Claude Code, permisos y seguridad
- 08:58:52 built-in tools
- 09:39:03 fiabilidad y calidad de salida
- 10:43:59 contexto a escala
- 11:29:51 MCP
- 11:41:19 Claude Code en CI/CD
- 12:14:57 escenarios

## 6. Código que corre

Repositorio: https://github.com/command0r/CCA-F

Lee estos archivos completos, no solo el README:

- https://raw.githubusercontent.com/command0r/CCA-F/main/S02/L04-Watch-The-Loop-Break/agent.py
- https://raw.githubusercontent.com/command0r/CCA-F/main/S02/L04-Watch-The-Loop-Break/tools_broken.py
- https://raw.githubusercontent.com/command0r/CCA-F/main/S02/L04-Watch-The-Loop-Break/tools_fixed.py
- https://raw.githubusercontent.com/command0r/CCA-F/main/S02/L07-Coordinator-Subagent-Demo/coordinator_demo.py
- https://raw.githubusercontent.com/command0r/CCA-F/main/S02/L12-Session-Management/02_resume.py
- https://raw.githubusercontent.com/command0r/CCA-F/main/S02/L12-Session-Management/03_fork.py
- https://raw.githubusercontent.com/command0r/CCA-F/main/S03/L07-MCP-Server-Demo/server.py
- https://raw.githubusercontent.com/command0r/CCA-F/main/S03/L07-MCP-Server-Demo/agent.py
- https://raw.githubusercontent.com/command0r/CCA-F/main/S04/L07-Configure-Claude-Code-Setup/after/CLAUDE.md
- https://raw.githubusercontent.com/command0r/CCA-F/main/S04/L07-Configure-Claude-Code-Setup/after/.claude/settings.json
- https://raw.githubusercontent.com/command0r/CCA-F/main/S04/L07-Configure-Claude-Code-Setup/after/.claude/skills/review/SKILL.md
- https://raw.githubusercontent.com/command0r/CCA-F/main/S04/L07-Configure-Claude-Code-Setup/after/.claude/rules/python.md
- https://raw.githubusercontent.com/command0r/CCA-F/main/S04/L07-Configure-Claude-Code-Setup/after/.claude/hooks/audit-bash.py
- https://raw.githubusercontent.com/command0r/CCA-F/main/S05/L08-Structured-Extractor-Scenario-6/extract.py
- https://raw.githubusercontent.com/command0r/CCA-F/main/S05/L08-Structured-Extractor-Scenario-6/schemas.py
- https://raw.githubusercontent.com/command0r/CCA-F/main/S05/L08-Structured-Extractor-Scenario-6/validators.py
- https://raw.githubusercontent.com/command0r/CCA-F/main/S05/L08-Structured-Extractor-Scenario-6/batch_extract.py
- https://raw.githubusercontent.com/command0r/CCA-F/main/S06/L03-Context-Compaction/compact_demo.py

Estos dos son laboratorio. Parte de lo que enseñan no entra en el examen (rate limits, detalle de prompt caching). Márcalos «no entra»:

- https://raw.githubusercontent.com/command0r/CCA-F/main/S06/L04-Retry-Behavior-529-vs-429/retry_demo.py
- https://raw.githubusercontent.com/command0r/CCA-F/main/S06/L06-Optimize-Multi-Turn-Agent/optimize_agent.py

## 7. Docs oficiales, solo si falta un hueco

- https://platform.claude.com/docs/en/build-with-claude/handling-stop-reasons
- https://platform.claude.com/docs/en/agents-and-tools/tool-use/handle-tool-calls
- https://platform.claude.com/docs/en/build-with-claude/structured-outputs
- https://platform.claude.com/docs/en/build-with-claude/batch-processing
- https://code.claude.com/docs/en/memory
- https://code.claude.com/docs/en/skills
- https://code.claude.com/docs/en/sub-agents
- https://code.claude.com/docs/en/hooks
- https://code.claude.com/docs/en/mcp
- https://code.claude.com/docs/en/agent-sdk/overview
- https://modelcontextprotocol.io/docs/getting-started/intro

## Reglas de examen

Saca la lista out-of-scope del PDF y no preguntes por eso: fine-tuning, arquitectura interna de Claude, Constitutional AI, RLHF, billing, rate limits, API keys, OAuth, embeddings, computer use, visión, streaming, configuración de un proveedor de nube, benchmarks, implementación de prompt caching, algoritmos de tokens, desplegar servidores MCP. El código de un servidor MCP vale para ver cómo se diseña la tool y el error, no como tema de infraestructura.

Puntos donde el producto ya se movió y el examen sigue la guía:

- La tool que lanza subagentes se llama Task en la guía. En Claude Code reciente el bloque puede decir Agent.
- `tool_choice` any o forzada se estudia como la guía, aunque modelos muy nuevos lo rechacen.
- MCP en el examen: proyecto (`.mcp.json`) frente a usuario (`~/.claude.json`).
- `allowed-tools`, en la guía, restringe las tools del skill.
- Un fork que hereda el historial no es la regla que examina la guía. El subagente normal solo ve lo que el coordinador escribe en su prompt.
- No confundas `fork_session`, el fork de un subagente y `context: fork` de un skill.

No copies las preguntas de muestra del PDF ni las de AI Cert Guides. Úsalas solo como molde de la trampa. Escribe ítems originales.

## Trampas que el examen contrapone

Enseña cada una como un par, no como una definición suelta.

- El bucle termina con `stop_reason: end_turn`. Un tope de iteraciones es un cortacircuitos. `max_tokens` es salida truncada, no éxito. No se ejecuta un `tool_use` incompleto.
- Workflow fijo si los pasos se conocen. Agente si el camino depende de lo que devuelven las tools.
- El prompt expresa una preferencia. Una regla que siempre debe cumplirse (identidad antes de un reembolso, un umbral de dinero) va en código: gate o hook, antes de la tool.
- PreToolUse bloquea la llamada. PostToolUse transforma el resultado. Un PostToolUse no deshace una acción que ya ocurrió.
- Hub-and-spoke. Los subagentes no se hablan entre sí. El coordinador enruta comunicación, errores e información.
- Un subagente no hereda el historial ni la salida de sus hermanos.
- Partir un tema en subtemas demasiado finos deja huecos enteros. La falla es del coordinador, no de los workers.
- Al subagente se le da objetivo y criterio de un buen resultado, no el procedimiento rígido.
- Tareas independientes: varias llamadas Task en la misma respuesta.
- El hallazgo viaja con claim, fuente (URL o documento) y localizador. Sin eso, el agente de síntesis no puede atribuirlo.
- Lista vacía = éxito vacío. Timeout = fallo de acceso, reintentable. Violación de política: no se reintenta.
- Dos tools con la misma descripción se confunden. La primera corrección es la descripción, no un few-shot en el system prompt.
- Pocos tools por rol. `tool_choice` auto permite texto; any exige alguna tool; forzada exige una tool concreta.
- Integración estándar (Jira, GitHub): servidor de comunidad. Custom solo para un flujo propio.
- El secreto no va en `.mcp.json`. La config compartida referencia una variable de entorno.
- Buscar en el repo es Grep o Glob. MCP es para sistemas externos.
- Si el ancla de Edit no es única, el fallback es Read completo y Write.
- Una norma de equipo va en el CLAUDE.md del proyecto, no en el del usuario. `@import` evita copiar el estándar.
- Command: lo dispara la persona, en `.claude/commands`. Skill: `SKILL.md`, con `context: fork`, `allowed-tools` y `argument-hint`.
- Reglas con globs para convenciones que cruzan carpetas. Plan mode para un cambio amplio o de arquitectura. Ejecución directa para un cambio pequeño y ya entendido.
- En CI, `-p` evita esperar input. La salida estructurada va con `--output-format json` y `--json-schema`. `CLAUDE_HEADLESS` y `--batch` no son la respuesta.
- El schema garantiza la forma. Un validador atrapa reglas de negocio (totales que no cuadran).
- Si el documento no tiene el dato, el campo es nullable. Obligarlo a llenarse induce fabricación.
- Reintentar con el error concreto sirve para un fallo de formato. Si el dato no está en la fuente, reintentar no lo crea.
- Message Batches: ahorro, hasta 24 h, sin SLA. Lo que bloquea un PR no va ahí. Lo fallido se reenvía por `custom_id`.
- Una revisión de muchos archivos: un pase por archivo y un pase de integración. Un 97 % global puede esconder un mal segmento: se mide por segmento.
- Montos, fechas, IDs y estados viven en un bloque persistente. Un resumen en prosa los pierde.
- Dos fuentes creíbles que no coinciden: se anotan ambas y el coordinador decide. No se elige un valor en silencio.
- Para reanudar tras un fallo, cada agente exporta su estado y el coordinador carga el manifest. Reanudar una sesión después de un cambio de código, sin decirlo, contamina el juicio.

## Qué entregar por cada tarea

Por cada tarea, en este orden:

1. **La decisión**, en cinco líneas, en español: qué elige el examen y cuál es el distractor vecino. Cita el número de tarea y la URL de la lección.
2. **La trampa**, en una frase.
3. **Un ejemplo de producción completo**, no un esquema. El caso es uno de los seis escenarios de la guía (reembolso con `get_customer` y `process_refund`, investigación con coordinador, Claude Code en un repo, productividad sobre un codebase, CI, extracción de contratos). Incluye el árbol de archivos con rutas reales y cada archivo entero: imports, bucle, `stop_reason`, `tool_result` unido por id, y el error estructurado si la tool falla. Básalo en los `.py` y `.md` de la sección 6. Incluye una corrida concreta: qué pidió la persona, qué devolvió la API, qué ejecutó el host, qué vio el modelo en el turno siguiente. La pieza que lo hace de producción y no de demo tiene que estar: el gate que bloquea `process_refund`, el secreto en variable de entorno, el `-p` en CI, o el `custom_id` del batch. Si alargas un demo, dilo. Si una pieza no está en las fuentes, escribe «no está en las fuentes». Nada de pseudocódigo, nada de `foo`/`bar`, nada de funciones cortadas con `...`.
4. **Dos tarjetas.** Anverso en inglés, reverso en español. Una de las dos es un contraste (cuándo A y no B).
5. **Dos preguntas originales en inglés.** Al menos una dice «select TWO». Los distractores son la solución vecina e incorrecta. Después de cada una: clave, por qué fallan las otras, número de tarea, explicación en español.

Al terminar el dominio:

- Un mapa mental en texto (raíz = dominio, ramas = tareas, hojas = la distinción que cae).
- Un guion de podcast de 8 minutos, conversación en español, un fallo y una decisión por tarea.
- La lista «si solo me queda una hora», con las decisiones de ese dominio.

Luego para y espera a que el usuario escriba CONTINÚA. No generes el dominio siguiente en el mismo turno.

## Cómo empezar

Empieza con una auditoría de unas diez líneas: versión leída en la portada del PDF, cuántas URLs de lección se abrieron, y en qué puntos AI Cert Guides o la guía de Cursor no coinciden con la 1.1.

Después genera solo el Dominio 1, tareas 1.1 a 1.7, con el formato de arriba.
