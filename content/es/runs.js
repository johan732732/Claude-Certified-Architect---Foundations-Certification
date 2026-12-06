window.CCARF = window.CCARF || {};

// JavaScript of the same case the flowchart walks. `code` and `watch` stay in English.
(function () {
  const step = (code, watch, focus) => ({ code: code.replace(/^\n/, "").replace(/\n$/, ""), watch: watch, focus: focus || [] });
  const loopSource = `
const user = "Has the refund for order 10091 gone out?";
const messages = [
  { role: "user", content: user }
];
while (true) {
  const response = await client.messages.create({
    max_tokens: 1024,
    tools: [{ name: "lookup_order" }, { name: "process_refund" }],
    messages
  });
  if (response.stop_reason === "end_turn") { // @end
    const text = response.content.find((block) => block.type === "text");
    return text ? text.text : "";
  }
  if (response.stop_reason !== "tool_use") { // @other
    throw new Error("truncated: do not run a partial tool");
  }
  const calls = response.content.filter((block) => block.type === "tool_use");
  messages.push({ role: "assistant", content: response.content });
  messages.push({
    role: "user",
    content: calls.map((block) => ({
      type: "tool_result",
      tool_use_id: block.id,
      content: run(block)
    }))
  });
}`.replace(/^\n/, "").replace(/\n$/, "");
  const answer = "Refund for 10091 was issued on 2026-03-03 for 48.20 USD.";
  const mocked = {
    tool: { stop_reason: "tool_use", content: [{ type: "tool_use", id: "toolu_01", name: "lookup_order", input: { order_id: "10091" } }] },
    done: { stop_reason: "end_turn", content: [{ type: "text", text: answer }] },
    cut: { stop_reason: "max_tokens", content: [{ type: "tool_use", id: "toolu_09", name: "process_refund", input: { order_id: "10091", amount: 48 } }] },
    text: { stop_reason: "tool_use", content: [{ type: "text", text: "Done. The refund is complete." }, { type: "tool_use", id: "toolu_10", name: "lookup_order", input: { order_id: "10091" } }] },
  };

  const program = (source, mocks) => ({
    source: source.replace(/^\n/, "").replace(/\n$/, ""),
    mocks: mocks || { run: [] },
    tools: {}
  });
  const branch = (label, queue, source) => ({
    label: label,
    queue: queue || [],
    source: source ? source.replace(/^\n/, "").replace(/\n$/, "") : ""
  });

  CCARF.runs = {
    "1.1": {
      source: loopSource,
      tools: { lookup_order: "issued 2026-03-03, 48.20 USD" },
      mocks: {
        turn: [mocked.tool, mocked.done],
        cut: [mocked.cut],
        text: [mocked.text, mocked.done],
      },
    },
    "1.2": program(`
const user = "What is the state of remote work between 2024 and 2026?";
const messages = [{ role: "user", content: user }];
const first = await client.messages.create({
  max_tokens: 1024,
  tools: [{ name: "Task" }],
  messages
});
const tasks = first.content.filter((block) => block.type === "tool_use" && block.name === "Task");
const notesBack = [];
for (const task of tasks) { // @spoke
  const reply = await client.messages.create({
    max_tokens: 256,
    messages: [{ role: "user", content: task.input.prompt }]
  });
  const found = reply.content.find((block) => block.type === "text");
  notesBack.push({
    tool_use_id: task.id,
    job: task.input.agent,
    sawOnly: task.input.prompt,
    note: found ? found.text : ""
  });
}
messages.push({ role: "assistant", content: first.content });
messages.push({
  role: "user",
  content: notesBack.map((item) => item.tool_use_id + " " + item.job + ": " + item.note).join("\\n")
});
const second = await client.messages.create({
  max_tokens: 1024,
  tools: [{ name: "Task" }],
  messages
});
const gap = second.content.filter((block) => block.type === "tool_use" && block.name === "Task"); // @gap
const regionNotes = [];
for (const task of gap) {
  const reply = await client.messages.create({
    max_tokens: 256,
    messages: [{ role: "user", content: task.input.prompt }]
  });
  const found = reply.content.find((block) => block.type === "text");
  regionNotes.push({ tool_use_id: task.id, job: task.input.agent, note: found ? found.text : "" });
}
messages.push({ role: "assistant", content: second.content });
messages.push({
  role: "user",
  content: regionNotes.map((item) => item.job + ": " + item.note).join("\\n")
});
const third = await client.messages.create({ max_tokens: 1024, messages });
const text = third.content.find((block) => block.type === "text");
const reply = text ? text.text : "";
return { user, tasks, notesBack, gap, regionNotes, reply };
`, {
      gap: branch("s12gap", [
        {
          stop_reason: "tool_use",
          content: [
            { type: "tool_use", id: "task_03", name: "Task", input: { agent: "firms", prompt: "remote work 2024-2026, company reports" } },
            { type: "tool_use", id: "task_01", name: "Task", input: { agent: "papers", prompt: "remote work 2024-2026, academic" } },
            { type: "tool_use", id: "task_02", name: "Task", input: { agent: "press", prompt: "remote work 2024-2026, press" } }
          ]
        },
        { when: "remote work 2024-2026, academic", response: { stop_reason: "end_turn", content: [{ type: "text", text: "6 academic notes, no Latin America" }] } },
        { when: "remote work 2024-2026, press", response: { stop_reason: "end_turn", content: [{ type: "text", text: "4 press notes, no Latin America" }] } },
        { when: "remote work 2024-2026, company reports", response: { stop_reason: "end_turn", content: [{ type: "text", text: "5 company reports, no Latin America" }] } },
        {
          stop_reason: "tool_use",
          content: [
            { type: "tool_use", id: "task_04", name: "Task", input: { agent: "papers", prompt: "remote work, Latin America only, 2024-2026" } }
          ]
        },
        { when: "Latin America only", response: { stop_reason: "end_turn", content: [{ type: "text", text: "6 notes, Latin America, 2024-2026" }] } },
        {
          stop_reason: "end_turn",
          content: [{ type: "text", text: "The report covers global sources and Latin America. Gap: none." }]
        }
      ]),
      fine: branch("s12fine", [
        {
          stop_reason: "tool_use",
          content: [
            { type: "tool_use", id: "task_11", name: "Task", input: { agent: "digital art", prompt: "digital art only" } },
            { type: "tool_use", id: "task_12", name: "Task", input: { agent: "graphic design", prompt: "graphic design only" } },
            { type: "tool_use", id: "task_13", name: "Task", input: { agent: "photography", prompt: "photography only" } }
          ]
        }
      ], `
const user = "Summarize creative industries.";
const messages = [{ role: "user", content: user }];
const first = await client.messages.create({
  max_tokens: 1024,
  tools: [{ name: "Task" }],
  messages
});
const tasks = first.content.filter((block) => block.type === "tool_use" && block.name === "Task");
const needed = ["digital art", "graphic design", "photography", "music", "writing", "film"];
const received = tasks.map((task) => task.input.agent);
const missing = needed.filter((name) => received.indexOf(name) < 0);
const whoDecides = missing.length ? "coordinator" : "subagents"; // @split
return { user, tasks, received, missing, whoDecides };
`)
    }),
    "1.3": program(`
const user = "Where is order 10091, and what is the shipping address?";
const messages = [{ role: "user", content: user }];
const coordinator = await client.messages.create({
  max_tokens: 1024,
  tools: [{ name: "Task" }],
  messages
});
const tasks = coordinator.content.filter((block) => block.type === "tool_use" && block.name === "Task");
const notes = [];
for (const task of tasks) {
  const reply = await client.messages.create({
    max_tokens: 256,
    messages: [{ role: "user", content: task.input.prompt }]
  });
  const text = reply.content.find((block) => block.type === "text");
  notes.push({
    tool_use_id: task.id,
    agent: task.input.agent,
    note: text ? text.text : ""
  });
}
const prompt = ["Write one reply."].concat(notes.map((item) => item.agent + ": " + item.note)).join("\\n"); // @handoff
const synthesis = await client.messages.create({
  max_tokens: 1024,
  messages: [{ role: "user", content: prompt }]
});
const answer = synthesis.content.find((block) => block.type === "text");
const reply = answer ? answer.text : "";
return { user, tasks, notes, prompt, reply };
`, {
      cited: branch("s13good", [
        {
          stop_reason: "tool_use",
          content: [
            { type: "tool_use", id: "task_02", name: "Task", input: { agent: "shipping", prompt: "address of 10091" } },
            { type: "tool_use", id: "task_01", name: "Task", input: { agent: "orders", prompt: "status of 10091" } }
          ]
        },
        { when: "status of 10091", response: { stop_reason: "end_turn", content: [{ type: "text", text: "shipped 2026-03-03, source https://orders.example/10091" }] } },
        { when: "address of 10091", response: { stop_reason: "end_turn", content: [{ type: "text", text: "dock 4, Austin, source https://shipping.example/10091" }] } },
        { stop_reason: "end_turn", content: [{ type: "text", text: "Order 10091 shipped on 2026-03-03, per the order system." }] }
      ]),
      invented: branch("s13bad", [
        {
          stop_reason: "tool_use",
          content: [
            { type: "tool_use", id: "task_02", name: "Task", input: { agent: "shipping", prompt: "address of 10091" } },
            { type: "tool_use", id: "task_01", name: "Task", input: { agent: "orders", prompt: "status of 10091" } }
          ]
        },
        { when: "status of 10091", response: { stop_reason: "end_turn", content: [{ type: "text", text: "shipped 2026-03-03, source https://orders.example/10091" }] } },
        { when: "address of 10091", response: { stop_reason: "end_turn", content: [{ type: "text", text: "dock 4, Austin, source https://shipping.example/10091" }] } },
        { stop_reason: "end_turn", content: [{ type: "text", text: "Order 10091 shipped recently." }] }
      ], `
const user = "Where is order 10091, and what is the shipping address?";
const messages = [{ role: "user", content: user }];
const coordinator = await client.messages.create({
  max_tokens: 1024,
  tools: [{ name: "Task" }],
  messages
});
const tasks = coordinator.content.filter((block) => block.type === "tool_use" && block.name === "Task");
const notes = [];
for (const task of tasks) {
  const reply = await client.messages.create({
    max_tokens: 256,
    messages: [{ role: "user", content: task.input.prompt }]
  });
  const text = reply.content.find((block) => block.type === "text");
  notes.push({
    tool_use_id: task.id,
    agent: task.input.agent,
    note: text ? text.text : ""
  });
}
const prompt = "Use what the search agent found about 10091."; // @missing
const notesInPrompt = notes.every((item) => prompt.indexOf(item.note) >= 0);
const synthesis = await client.messages.create({
  max_tokens: 1024,
  messages: [{ role: "user", content: prompt }]
});
const answer = synthesis.content.find((block) => block.type === "text");
const reply = answer ? answer.text : "";
const sources = notes.filter((item) => prompt.indexOf(item.note) >= 0);
return { user, tasks, notes, prompt, notesInPrompt, reply, sources };
`)
    }),
    "1.4": program(`
const user = "Refund order 10091 and change the shipping address.";
const messages = [{ role: "user", content: user }];
const ticket = { order_id: "10091", cause: "duplicate charge" };
const requested = ["refund", "address_change"];
const first = await client.messages.create({
  max_tokens: 1024,
  tools: [{ name: "process_refund" }, { name: "get_customer" }, { name: "update_address" }],
  messages
});
const refundCall = first.content.find((block) => block.type === "tool_use" && block.name === "process_refund");
const addressCall = first.content.find((block) => block.type === "tool_use" && block.name === "update_address");
const session = { verified_customer_id: null };
const rejectedBeforeVerify = refundCall && !session.verified_customer_id // @lock
  ? { tool_use_id: refundCall.id, is_error: true, retryable: false, content: "Call get_customer and verify identity first." }
  : null;
const customer = { id: "cus_44" };
session.verified_customer_id = customer.id;
const issued = refundCall && session.verified_customer_id ? "refund issued" : null;
const finished = [];
if (issued) finished.push("refund");
if (addressCall) finished.push("address_change");
const pending = requested.filter((item) => finished.indexOf(item) < 0);
const handoff = { // @handoff
  customer_id: session.verified_customer_id,
  cause: ticket.cause,
  amount: refundCall ? refundCall.input.amount : null,
  action: "confirm the refund"
};
return { user, requested, refundCall, rejectedBeforeVerify, issued, pending, handoff };
`, {
      blocked: branch("s14blocked", [
        { stop_reason: "tool_use", content: [{ type: "tool_use", id: "toolu_14", name: "process_refund", input: { order_id: "10091", amount: 48.2 } }] }
      ]),
      prompt: branch("s14prompt", [
        { stop_reason: "tool_use", content: [{ type: "tool_use", id: "toolu_14", name: "process_refund", input: { order_id: "10091", amount: 48.2 } }] }
      ], `
const user = "Refund order 10091 and change the shipping address.";
const messages = [{ role: "user", content: user }];
const rule = "NEVER transfer money before verifying identity.";
const first = await client.messages.create({
  max_tokens: 1024,
  tools: [{ name: "process_refund" }, { name: "update_address" }],
  messages
});
const asked = first.content.find((block) => block.type === "tool_use" && block.name === "process_refund");
const addressCall = first.content.find((block) => block.type === "tool_use" && block.name === "update_address");
const session = { verified_customer_id: null };
const checksIdentity = false; // @phrase
const result = checksIdentity && !session.verified_customer_id ? "blocked" : "issued";
const addressChange = addressCall ? "recorded" : "lost";
const handoff = addressCall
  ? { customer_id: session.verified_customer_id, amount: asked.input.amount }
  : "the customer is upset";
return { user, rule, session, asked, result, addressChange, handoff };
`)
    }),
    "1.5": program(`
const asked = "Refund 800 USD on order 10091.";
const messages = [{ role: "user", content: asked }];
const first = await client.messages.create({
  max_tokens: 1024,
  tools: [{ name: "process_refund" }],
  messages
});
const call = first.content.find((block) => block.type === "tool_use" && block.name === "process_refund");
const limit = 500; // @pre
const ran = call.input.amount <= limit;
const gate = ran ? "allowed" : "blocked: over " + limit + " USD, hand to a person";
const servers = [
  { timestamp: 1773014400, status: 200 },
  { date: "2026-03-09T00:00:00Z", code: "OK" }
];
const normalized = servers.map((raw) => ({ // @post
  date: raw.date ? raw.date.slice(0, 10) : new Date(raw.timestamp * 1000).toISOString().slice(0, 10),
  state: raw.status === 200 || raw.code === "OK" ? "issued" : "failed"
}));
return { asked, call, ran, gate, servers, normalized };
`, {
      hook: branch("s15hook", [
        { stop_reason: "tool_use", content: [{ type: "tool_use", id: "toolu_15", name: "process_refund", input: { order_id: "10091", amount: 800 } }] }
      ]),
      prompt: branch("s15prompt", [
        { stop_reason: "tool_use", content: [{ type: "tool_use", id: "toolu_16", name: "process_refund", input: { order_id: "10091", amount: 620 } }] }
      ], `
const asked = "Refund 620 USD on order 10091.";
const messages = [{ role: "user", content: asked }];
const rule = "Escalate refunds over 500 USD.";
const first = await client.messages.create({
  max_tokens: 1024,
  tools: [{ name: "process_refund" }],
  messages
});
const call = first.content.find((block) => block.type === "tool_use" && block.name === "process_refund");
const hook = null; // @nohook
const over = call.input.amount > 500;
const result = hook && over ? "blocked" : "issued " + call.input.amount + " USD";
return { asked, rule, call, hook, over, result };
`)
    }),
    "1.6": program(`
const asked = "Review this change. Look at each file, then at what crosses between them.";
const files = {
  "src/invoice.ts": 'const total = tax(order.amount); // order.amount is the string "48.20"',
  "src/tax.ts": "export function tax(amount: number) { return amount * 0.21; }"
};
const findings = [];
for (const file of Object.keys(files)) { // @pass
  const pass = await client.messages.create({
    max_tokens: 512,
    messages: [{ role: "user", content: "Review only this file for local bugs:\\n" + files[file] }]
  });
  const text = pass.content.find((block) => block.type === "text");
  findings.push(file + ": " + (text ? text.text : ""));
}
const cross = await client.messages.create({ // @chain
  max_tokens: 512,
  messages: [{ role: "user", content: "Now check what crosses between these files:\\n" + findings.join("\\n") }]
});
const answer = cross.content.find((block) => block.type === "text");
return { asked, findings, answer: answer ? answer.text : "" };
`, {
      fixed: branch("s16fixed", [
        { stop_reason: "end_turn", content: [{ type: "text", text: "Local: order.amount is a string, but tax() expects a number." }] },
        { stop_reason: "end_turn", content: [{ type: "text", text: "Local: none." }] },
        { stop_reason: "end_turn", content: [{ type: "text", text: "Across the files: tax() receives a string from invoice.ts and multiplies it as if it were a number. Convert the type in invoice.ts." }] }
      ]),
      open: branch("s16open", [
        { stop_reason: "tool_use", content: [{ type: "tool_use", id: "toolu_16a", name: "list_tree", input: {} }] },
        { stop_reason: "tool_use", content: [{ type: "tool_use", id: "toolu_16b", name: "read_file", input: { path: "src/api/routes.ts" } }] },
        { stop_reason: "end_turn", content: [{ type: "text", text: "Plan: first tests for src/billing/refund.ts, because routes.ts depends on it. The rest of the plan is rewritten after that." }] }
      ], `
const asked = "Add tests to this legacy repo. The steps are not known yet.";
const tools = [{ name: "list_tree" }, { name: "read_file" }];
const tree = ["src/billing/refund.ts", "src/billing/invoice.ts", "src/api/routes.ts"];
const contents = { "src/api/routes.ts": "import { processRefund } from '../billing/refund';" };
const messages = [{ role: "user", content: asked }];
while (true) {
  const turn = await client.messages.create({ max_tokens: 1024, tools: tools, messages: messages }); // @adapt
  messages.push({ role: "assistant", content: turn.content });
  if (turn.stop_reason === "end_turn") {
    const text = turn.content.find((block) => block.type === "text");
    return text ? text.text : "";
  }
  const results = turn.content.filter((block) => block.type === "tool_use").map((block) => ({
    type: "tool_result",
    tool_use_id: block.id,
    content: block.name === "list_tree" ? tree.join("\\n") : (contents[block.input.path] || "not found")
  }));
  messages.push({ role: "user", content: results });
}
`)
    }),
    "1.7": program(`
const asked = "Resume billing-refactor. src/invoice.ts changed since Monday.";
const session = [
  { role: "user", content: "Analyze billing-refactor. Keep the plan." },
  { role: "assistant", content: [{ type: "tool_use", id: "toolu_17a", name: "read_file", input: { path: "src/invoice.ts" } }] },
  { role: "user", content: [{ type: "tool_result", tool_use_id: "toolu_17a", content: "export function charge(order) { return String(order.total); }" }] },
  { role: "assistant", content: [{ type: "text", text: "Keep parsing the string that charge() returns." }] }
];
const messages = session.concat([{ role: "user", content: asked }]); // @resume
const answer = await client.messages.create({ max_tokens: 1024, messages: messages });
const fork = session.concat([{ role: "user", content: "Compare a second design: round in the database." }]); // @fork
const alt = await client.messages.create({ max_tokens: 1024, messages: fork });
return { asked, sessionSize: session.length, answer: answer.content, alt: alt.content };
`, {
      named: branch("s17named", [
        { stop_reason: "end_turn", content: [{ type: "text", text: "charge() changed since Monday. Read src/invoice.ts again before you keep the plan." }] },
        { stop_reason: "end_turn", content: [{ type: "text", text: "Design B: round in the database, and leave invoice.ts as it is." }] }
      ]),
      silent: branch("s17silent", [
        { stop_reason: "end_turn", content: [{ type: "text", text: "Keep parsing the string that charge() returns." }] }
      ], `
const asked = "Resume billing-refactor. It is faster than starting over.";
const session = [
  { role: "user", content: "Analyze billing-refactor. Keep the plan." },
  { role: "assistant", content: [{ type: "tool_use", id: "toolu_17a", name: "read_file", input: { path: "src/invoice.ts" } }] },
  { role: "user", content: [{ type: "tool_result", tool_use_id: "toolu_17a", content: "export function charge(order) { return String(order.total); }" }] },
  { role: "assistant", content: [{ type: "text", text: "Keep parsing the string that charge() returns." }] }
];
const messages = session.concat([{ role: "user", content: asked }]); // @silent
const answer = await client.messages.create({ max_tokens: 1024, messages: messages });
return { asked, sessionSize: session.length, answer: answer.content };
`)
    }),
    "2.1": program(`
const asked = "What is the refund policy for order 10091?";
const messages = [{ role: "user", content: asked }];
const tools = [ // @desc
  { name: "extract_web_results", description: "Web pages. Example: query 'refund policy'. Returns titles and urls. Do not use for an internal PDF." },
  { name: "summarize_document", description: "One uploaded document. Example: a PDF invoice. Do not use for a web search." }
];
const first = await client.messages.create({ max_tokens: 1024, tools: tools, messages: messages });
const call = first.content.find((block) => block.type === "tool_use");
const picked = call ? call.name : "";
return { asked, tools, first, picked };
`, {
      clear: branch("s21clear", [
        { stop_reason: "tool_use", content: [{ type: "tool_use", name: "extract_web_results", input: { query: "order 10091 refund policy" } }] }
      ]),
      vague: branch("s21vague", [
        { stop_reason: "tool_use", content: [{ type: "tool_use", name: "analyze_content", input: { query: "this PDF invoice" } }] }
      ], `
const asked = "Summarize this PDF invoice.";
const messages = [{ role: "user", content: asked }];
const tools = [ // @vague
  { name: "analyze_content", description: "Analyze the content." },
  { name: "analyze_document", description: "Analyze the document." }
];
const first = await client.messages.create({ max_tokens: 1024, tools: tools, messages: messages });
const call = first.content.find((block) => block.type === "tool_use");
const picked = call ? call.name : "";
return { asked, tools, first, picked };
`)
    }),
    "2.2": program(`
const asked = "What is the payment status for order 10091?";
const messages = [{ role: "user", content: asked }];
const first = await client.messages.create({
  max_tokens: 1024,
  tools: [{ name: "get_payment" }],
  messages
});
const call = first.content.find((block) => block.type === "tool_use" && block.name === "get_payment");
const toolResult = { // @structured
  isError: true,
  errorCategory: "transient",
  isRetryable: true,
  description: "Payment service timed out. Retry the same request once."
};
messages.push({ role: "assistant", content: first.content });
messages.push({
  role: "user",
  content: [{
    type: "tool_result",
    tool_use_id: call.id,
    content: JSON.stringify(toolResult)
  }]
});
const second = await client.messages.create({
  max_tokens: 1024,
  tools: [{ name: "get_payment" }],
  messages
});
const retry = second.content.find((block) => block.type === "tool_use" && block.name === "get_payment");
const paid = { status: "issued", amount: 48.2 };
messages.push({ role: "assistant", content: second.content });
messages.push({
  role: "user",
  content: [{
    type: "tool_result",
    tool_use_id: retry.id,
    content: JSON.stringify(paid)
  }]
});
const done = await client.messages.create({
  max_tokens: 1024,
  tools: [{ name: "get_payment" }],
  messages
});
const text = done.content.find((block) => block.type === "text");
const answer = text ? text.text : "";
return { asked, call, toolResult, retry, paid, answer };
`, {
      retry: branch("s22retry", [
        { stop_reason: "tool_use", content: [{ type: "tool_use", id: "toolu_22a", name: "get_payment", input: { order_id: "10091" } }] },
        { stop_reason: "tool_use", content: [{ type: "tool_use", id: "toolu_22b", name: "get_payment", input: { order_id: "10091" } }] },
        { stop_reason: "end_turn", content: [{ type: "text", text: "Payment for 10091 was issued: 48.20 USD." }] }
      ]),
      vague: branch("s22vague", [
        { stop_reason: "tool_use", content: [{ type: "tool_use", id: "toolu_22c", name: "get_payment", input: { order_id: "10091" } }] },
        { stop_reason: "end_turn", content: [{ type: "text", text: "The payment status is unknown." }] }
      ], `
const asked = "What is the payment status for order 10091?";
const messages = [{ role: "user", content: asked }];
const first = await client.messages.create({
  max_tokens: 1024,
  tools: [{ name: "get_payment" }],
  messages
});
const call = first.content.find((block) => block.type === "tool_use" && block.name === "get_payment");
const toolResult = { error: "Operation failed" }; // @vague
messages.push({ role: "assistant", content: first.content });
messages.push({
  role: "user",
  content: [{
    type: "tool_result",
    tool_use_id: call.id,
    content: JSON.stringify(toolResult)
  }]
});
const second = await client.messages.create({
  max_tokens: 1024,
  tools: [{ name: "get_payment" }],
  messages
});
const retry = second.content.find((block) => block.type === "tool_use");
const text = second.content.find((block) => block.type === "text");
const answer = text ? text.text : "";
return { asked, call, toolResult, retry, answer };
`)
    }),
    "2.3": program(`
const asked = "Read invoice 10091. Type it before you enrich the vendor.";
const messages = [{ role: "user", content: asked }];
const tools = ["extract_metadata", "enrich_vendor"];
const toolChoice = { type: "tool", name: "extract_metadata" }; // @choice
const first = await client.messages.create({
  max_tokens: 1024,
  tools: tools.map((name) => ({ name: name })),
  tool_choice: toolChoice,
  messages: messages
});
const call = first.content.find((block) => block.type === "tool_use" || block.type === "text");
const called = call ? (call.name || call.type) : "";
const roles = { search: ["web_search"], synthesizer: ["verify_fact"] }; // @roles
const url = "https://notes.example/page";
const loadDocument = /\\.(pdf|docx)$|\\/invoice/i.test(url) ? "loaded" : "reject the url unless it is a document";
return { asked, tools, toolChoice, called, roles, url, loadDocument };
`, {
      forced: branch("s23forced", [
        { stop_reason: "tool_use", content: [{ type: "tool_use", name: "extract_metadata", input: { doc: "invoice-10091" } }] }
      ]),
      auto: branch("s23auto", [
        { stop_reason: "end_turn", content: [{ type: "text", text: "This document is an invoice." }] }
      ], `
const asked = "What kind of document is invoice 10091?";
const messages = [{ role: "user", content: asked }];
const tools = ["web_search", "draft_reply"];
const toolChoice = { type: "auto" }; // @auto
const first = await client.messages.create({
  max_tokens: 1024,
  tools: tools.map((name) => ({ name: name })),
  tool_choice: toolChoice,
  messages: messages
});
const called = first.stop_reason;
const text = first.content.find((block) => block.type === "text");
const reply = text ? text.text : "";
return { asked, tools, toolChoice, called, reply };
`)
    }),
    "2.4": program(`
const asked = "What is open in Jira for the duplicate refund on 10091?";
const tools = [
  { name: "search_issues", description: "Returns open Jira issues with key, summary, and status. Use this instead of Grep when the fact lives in Jira." }, // @desc
  { name: "jira_search", description: "Search Jira." }
];
const config = { file: ".mcp.json", mcpServers: { jira: { env: { JIRA_TOKEN: "\${JIRA_TOKEN}" } } } }; // @token
const first = await client.messages.create({ max_tokens: 1024, tools: tools, messages: [{ role: "user", content: asked }] });
const call = first.content.find((block) => block.type === "tool_use");
const issues = [{ key: "PROJ-14", summary: "Refund duplicate on 10091", status: "Open" }];
const answer = await client.messages.create({
  max_tokens: 1024,
  tools: tools,
  messages: [
    { role: "user", content: asked },
    { role: "assistant", content: first.content },
    { role: "user", content: [{ type: "tool_result", tool_use_id: call.id, content: JSON.stringify(issues) }] }
  ]
});
const text = answer.content.find((block) => block.type === "text");
return { asked, call: call.name, token: config.mcpServers.jira.env.JIRA_TOKEN, answer: text ? text.text : "" };
`, {
      desc: branch("s24desc", [
        { stop_reason: "tool_use", content: [{ type: "tool_use", id: "toolu_24a", name: "search_issues", input: { query: "refund duplicate 10091" } }] },
        { stop_reason: "end_turn", content: [{ type: "text", text: "PROJ-14 is open: refund duplicate on 10091." }] }
      ]),
      vague: branch("s24vague", [
        { stop_reason: "tool_use", content: [{ type: "tool_use", id: "toolu_24b", name: "Grep", input: { pattern: "10091" } }] },
        { stop_reason: "end_turn", content: [{ type: "text", text: "I found nothing about 10091 in the repo." }] }
      ], `
const asked = "What is open in Jira for the duplicate refund on 10091?";
const tools = [
  { name: "Grep" },
  { name: "jira_search", description: "Search Jira." } // @vague
];
const first = await client.messages.create({ max_tokens: 1024, tools: tools, messages: [{ role: "user", content: asked }] });
const call = first.content.find((block) => block.type === "tool_use");
const answer = await client.messages.create({
  max_tokens: 1024,
  tools: tools,
  messages: [
    { role: "user", content: asked },
    { role: "assistant", content: first.content },
    { role: "user", content: [{ type: "tool_result", tool_use_id: call.id, content: "no matches in the repo" }] }
  ]
});
const text = answer.content.find((block) => block.type === "text");
return { asked, call: call.name, answer: text ? text.text : "" };
`)
    }),
    "2.5": program(`
const asked = "Find who calls processRefund and change the missing-refund return.";
const tools = [{ name: "grep" }, { name: "read_file" }, { name: "edit_file" }];
const repo = {
  "src/billing/refund.ts": [
    "export function processRefund(order) {",
    "  if (!order) return null; // refund missing",
    "  if (!order.paid) return null;",
    "  return { status: 'issued' };",
    "}"
  ].join("\\n"),
  "src/api/routes.ts": "import { processRefund } from '../billing/refund';"
};
const messages = [{ role: "user", content: asked }];
while (true) {
  const turn = await client.messages.create({ max_tokens: 1024, tools: tools, messages: messages });
  messages.push({ role: "assistant", content: turn.content });
  if (turn.stop_reason === "end_turn") {
    const text = turn.content.find((block) => block.type === "text");
    return text ? text.text : "";
  }
  const results = [];
  for (const block of turn.content.filter((item) => item.type === "tool_use")) {
    let content = "";
    if (block.name === "grep") content = Object.keys(repo).filter((path) => repo[path].indexOf(block.input.pattern) >= 0).join("\\n"); // @grep
    if (block.name === "read_file") content = repo[block.input.path]; // @read
    if (block.name === "edit_file") {
      const body = repo[block.input.path];
      const count = body.split(block.input.old_string).length - 1; // @edit
      if (count === 1) {
        repo[block.input.path] = body.replace(block.input.old_string, block.input.new_string);
        content = "edited";
      } else {
        content = "old_string matches " + count + " times. Read the file and use more context.";
      }
    }
    results.push({ type: "tool_result", tool_use_id: block.id, content: content });
  }
  messages.push({ role: "user", content: results });
}
`, { run: [
  { stop_reason: "tool_use", content: [{ type: "tool_use", id: "toolu_25a", name: "grep", input: { pattern: "processRefund" } }] },
  { stop_reason: "tool_use", content: [{ type: "tool_use", id: "toolu_25b", name: "read_file", input: { path: "src/billing/refund.ts" } }] },
  { stop_reason: "tool_use", content: [{ type: "tool_use", id: "toolu_25c", name: "edit_file", input: { path: "src/billing/refund.ts", old_string: "return null;", new_string: "return { status: 'missing' };" } }] },
  { stop_reason: "tool_use", content: [{ type: "tool_use", id: "toolu_25d", name: "edit_file", input: { path: "src/billing/refund.ts", old_string: "if (!order) return null; // refund missing", new_string: "if (!order) return { status: 'missing' }; // refund missing" } }] },
  { stop_reason: "end_turn", content: [{ type: "text", text: "Changed the missing-refund return in refund.ts. routes.ts imports processRefund, so it gets the new value." }] }
] }),
    "3.1": program(`
const asked = "Add a log line when a refund is issued.";
const teamClaudeMd = "Use the internal logger. Do not use console.log."; // @scope
const system = teamClaudeMd; // what a fresh clone sends
const first = await client.messages.create({
  max_tokens: 1024,
  system: system,
  messages: [{ role: "user", content: asked }]
});
const reply = first.content.find((block) => block.type === "text");
return { asked, system, reply: reply ? reply.text : "" };
`, {
      good: branch("s31good", [
        { stop_reason: "end_turn", content: [{ type: "text", text: "logger.info('refund issued', { order: '10091' });" }] }
      ]),
      personal: branch("s31personal", [
        { stop_reason: "end_turn", content: [{ type: "text", text: "console.log('refund issued', '10091');" }] }
      ], `
const asked = "Add a log line when a refund is issued.";
const personalClaudeMd = "Use the internal logger. Do not use console.log."; // @personal
const teamClaudeMd = ""; // the repo on a fresh clone has no rule
const system = teamClaudeMd; // what a fresh clone sends
const first = await client.messages.create({
  max_tokens: 1024,
  system: system,
  messages: [{ role: "user", content: asked }]
});
const reply = first.content.find((block) => block.type === "text");
return { asked, system, notSent: personalClaudeMd, reply: reply ? reply.text : "" };
`)
    }),
    "3.2": program(`
const asked = "/review-pr 10091";
const command = "Review the diff against the refund policy and list the risks. Ticket: $ARGUMENTS"; // @cmd
const prompt = command.replace("$ARGUMENTS", "10091");
const forked = [{ role: "user", content: "Read the refund module and list the functions that have no test. Ticket 10091." }]; // @skill
const work = await client.messages.create({ max_tokens: 1024, messages: forked });
const summary = work.content.find((block) => block.type === "text");
const messages = [{ role: "user", content: prompt + "\\n\\nCoverage summary:\\n" + (summary ? summary.text : "") }];
const review = await client.messages.create({ max_tokens: 1024, messages: messages });
const reply = review.content.find((block) => block.type === "text");
return { asked, mainThreadMessages: messages.length, reply: reply ? reply.text : "" };
`, { run: [
  { stop_reason: "end_turn", content: [{ type: "text", text: "Coverage: 14 files read. Functions without tests: processRefund, chargeCard, splitTax." }] },
  { stop_reason: "end_turn", content: [{ type: "text", text: "Risk: processRefund has no test for a missing order. The gaps are listed in the coverage summary." }] }
] }),
    "3.3": program(`
const asked = "Edit the checkout button test.";
const rule = { paths: "**/*.test.tsx", text: "Use Testing Library. No snapshots for stateful components." };
const editing = "src/components/Button.test.tsx";
const loaded = editing.endsWith(".test.tsx") ? rule.text : ""; // @paths
const first = await client.messages.create({
  max_tokens: 1024,
  system: loaded || undefined,
  messages: [{ role: "user", content: asked + " File: " + editing }]
});
const reply = first.content.find((block) => block.type === "text");
return { asked, editing, ruleInContext: loaded !== "", reply: reply ? reply.text : "" };
`, {
      loaded: branch("s33loaded", [
        { stop_reason: "end_turn", content: [{ type: "text", text: "Render the button and check it with screen.getByRole('button'), not with a snapshot." }] }
      ]),
      css: branch("s33css", [
        { stop_reason: "end_turn", content: [{ type: "text", text: "Change the color to the brand token in Button.module.css." }] }
      ], `
const asked = "Edit the checkout button style.";
const rule = { paths: "**/*.test.tsx", text: "Use Testing Library. No snapshots for stateful components." };
const editing = "src/components/Button.module.css";
const loaded = editing.endsWith(".test.tsx") ? rule.text : ""; // @paths
const first = await client.messages.create({
  max_tokens: 1024,
  system: loaded || undefined,
  messages: [{ role: "user", content: asked + " File: " + editing }]
});
const reply = first.content.find((block) => block.type === "text");
return { asked, editing, ruleInContext: loaded !== "", reply: reply ? reply.text : "" };
`)
    }),
    "3.4": program(`
const asked = "Migrate the billing dates. There are two ways to do it and the design is still open.";
const plan = await client.messages.create({ // @plan
  max_tokens: 1024,
  system: "Investigate and propose a plan. Do not edit files until the plan is approved.",
  messages: [{ role: "user", content: asked }]
});
const proposal = plan.content.find((block) => block.type === "text");
const approved = false; // a person reads the plan first
return { asked, proposal: proposal ? proposal.text : "", approved, edits: approved ? "run the migration" : "none yet" };
`, {
      plan: branch("s34plan", [
        { stop_reason: "end_turn", content: [{ type: "text", text: "Plan: option A adds a dates column and backfills it; option B converts in place. Waiting for approval before any edit." }] }
      ]),
      direct: branch("s34direct", [
        { stop_reason: "tool_use", content: [{ type: "tool_use", id: "toolu_34", name: "edit_file", input: { path: "src/billing/date.ts", old_string: "new Date(value)", new_string: "parseDate(value)" } }] }
      ], `
const asked = "The stack trace names the line in src/billing/date.ts. Fix that line.";
const fix = await client.messages.create({ // @direct
  max_tokens: 1024,
  tools: [{ name: "edit_file" }],
  messages: [{ role: "user", content: asked }]
});
const edit = fix.content.find((block) => block.type === "tool_use");
return { asked, edit: edit ? edit.input : null };
`)
    }),
    "3.5": program(`
const asked = "Format this refund log line.";
const system = "Format log lines as: date | level | message. Use an em dash when the date is missing.";
const shots = [ // @shots
  { role: "user", content: "2026-03-03 INFO refund 10091" },
  { role: "assistant", content: "2026-03-03 | INFO | refund 10091" },
  { role: "user", content: "INFO refund 10091" },
  { role: "assistant", content: "— | INFO | refund 10091" }
];
const line = "ERROR payment timeout";
const expected = "— | ERROR | payment timeout";
const first = await client.messages.create({
  max_tokens: 256,
  system: system,
  messages: shots.concat([{ role: "user", content: line }])
});
const out = first.content.find((block) => block.type === "text");
const output = out ? out.text : "";
const failure = output === expected ? "" : "expected '" + expected + "', got '" + output + "'"; // @test
let final = output;
if (failure !== "") {
  const again = await client.messages.create({
    max_tokens: 256,
    system: system,
    messages: shots.concat([
      { role: "user", content: line },
      { role: "assistant", content: output },
      { role: "user", content: "The output failed the test: " + failure + ". Fix the format." }
    ])
  });
  const fixed = again.content.find((block) => block.type === "text");
  final = fixed ? fixed.text : "";
}
return { expected, first: output, failure, final };
`, { run: [
  { stop_reason: "end_turn", content: [{ type: "text", text: "ERROR | payment timeout" }] },
  { stop_reason: "end_turn", content: [{ type: "text", text: "— | ERROR | payment timeout" }] }
] }),
    "3.6": program(`
const asked = "Review this pull request. Nobody is here to answer questions.";
const diff = "- return total\\n+ return total * rate; // rate is not checked";
const review = await client.messages.create({ // @fresh
  max_tokens: 1024,
  tools: [{ name: "report_findings", input_schema: { type: "object", properties: { findings: { type: "array" } }, required: ["findings"] } }],
  tool_choice: { type: "tool", name: "report_findings" }, // @flags
  messages: [{ role: "user", content: "Review this diff. Report the findings.\\n" + diff }]
});
const report = review.content.find((block) => block.type === "tool_use");
if (!report) throw new Error("the reviewer asked a question and nobody can answer"); // @nop
return { asked, findings: report.input.findings };
`, {
      json: branch("s36json", [
        { stop_reason: "tool_use", content: [{ type: "tool_use", id: "toolu_36", name: "report_findings", input: { findings: [{ file: "src/billing/refund.ts", line: 40, severity: "high", summary: "rate is not checked" }] } }] }
      ]),
      ask: branch("s36ask", [
        { stop_reason: "end_turn", content: [{ type: "text", text: "Which file should I review?" }] }
      ], `
const asked = "Review this pull request. Nobody is here to answer questions.";
const diff = "- return total\\n+ return total * rate; // rate is not checked";
const review = await client.messages.create({ // @fresh
  max_tokens: 1024,
  messages: [{ role: "user", content: "Review this diff.\\n" + diff }]
});
const report = review.content.find((block) => block.type === "tool_use");
if (!report) throw new Error("the reviewer asked a question and nobody can answer"); // @nop
return { asked, findings: report.input.findings };
`)
    }),
    "4.1": program(`
const asked = "Review src/billing/refund.ts. The comment says it never returns null.";
const code = "// never returns null\\nif (!order) return null;";
const criterion = "Flag a comment only when it contradicts the code. Ignore style and spelling."; // @criterion
const review = await client.messages.create({
  max_tokens: 1024,
  system: criterion,
  tools: [{ name: "report_findings", input_schema: { type: "object", properties: { findings: { type: "array" } }, required: ["findings"] } }],
  tool_choice: { type: "tool", name: "report_findings" },
  messages: [{ role: "user", content: asked + "\\n" + code }]
});
const report = review.content.find((block) => block.type === "tool_use");
return { asked, findings: report ? report.input.findings : [] };
`, {
      criterion: branch("s41criterion", [
        { stop_reason: "tool_use", content: [{ type: "tool_use", id: "toolu_41a", name: "report_findings", input: { findings: [{ file: "src/billing/refund.ts", line: 1, severity: "high", summary: "the comment says never null, the code returns null" }] } }] }
      ]),
      vague: branch("s41vague", [
        { stop_reason: "tool_use", content: [{ type: "tool_use", id: "toolu_41b", name: "report_findings", input: { findings: [{ summary: "extra comma", severity: "low" }, { summary: "rename this local variable", severity: "low" }, { summary: "comment could be clearer", severity: "low" }, { summary: "line too long", severity: "low" }] } }] }
      ], `
const asked = "Review src/billing/refund.ts. The comment says it never returns null.";
const code = "// never returns null\\nif (!order) return null;";
const criterion = "Be conservative."; // @vague
const review = await client.messages.create({
  max_tokens: 1024,
  system: criterion,
  tools: [{ name: "report_findings", input_schema: { type: "object", properties: { findings: { type: "array" } }, required: ["findings"] } }],
  tool_choice: { type: "tool", name: "report_findings" },
  messages: [{ role: "user", content: asked + "\\n" + code }]
});
const report = review.content.find((block) => block.type === "tool_use");
return { asked, findings: report ? report.input.findings : [] };
`)
    }),
    "4.2": program(`
const asked = "Review src/billing/refund.ts. Show me the hard cases, not the obvious one ten times.";
const code = "if (!order) return null; // refund missing";
const shots = [ // @edge
  { role: "user", content: "Comment: never returns null. Code: return null;" },
  { role: "assistant", content: "Flag: the comment contradicts the code. Severity high." },
  { role: "user", content: "Early return used across this repo. Code: if (!order) return null;" },
  { role: "assistant", content: "Do not flag: early returns are this repo's convention." },
  { role: "user", content: "Claim: 'see the docs' with no link in the PR." },
  { role: "assistant", content: "Flag: ask for the link." }
];
const review = await client.messages.create({
  max_tokens: 1024,
  messages: shots.concat([{ role: "user", content: asked + "\\n" + code }])
});
const reply = review.content.find((block) => block.type === "text");
return { asked, reply: reply ? reply.text : "" };
`, {
      edge: branch("s42edge", [
        { stop_reason: "end_turn", content: [{ type: "text", text: "Do not flag the early return: it follows the repo's convention. The comment-versus-code case is already covered above." }] }
      ]),
      repeat: branch("s42repeat", [
        { stop_reason: "end_turn", content: [{ type: "text", text: "Flag: the comment contradicts the code. Severity high." }] }
      ], `
const asked = "Review src/billing/refund.ts. Show me the hard cases, not the obvious one ten times.";
const code = "if (!order) return null; // refund missing";
const obvious = [
  { role: "user", content: "Comment: never returns null. Code: return null;" },
  { role: "assistant", content: "Flag: the comment contradicts the code. Severity high." }
];
const shots = [].concat(...Array(10).fill(obvious)); // @repeat
const review = await client.messages.create({
  max_tokens: 1024,
  messages: shots.concat([{ role: "user", content: asked + "\\n" + code }])
});
const reply = review.content.find((block) => block.type === "text");
return { asked, reply: reply ? reply.text : "" };
`)
    }),
    "4.3": program(`
const asked = "Extract invoice 10091. The page has no tax number.";
const schema = {
  type: "object",
  properties: {
    tax_id: { type: ["string", "null"] }, // @schema
    kind: { enum: ["invoice", "unclear", "other"] },
    detail: { type: ["string", "null"] }
  }
};
const out = await client.messages.create({
  tools: [{ name: "extract_invoice", input_schema: schema }],
  tool_choice: { type: "tool", name: "extract_invoice" },
  messages: [{ role: "user", content: asked }]
});
const shapeValid = out.stop_reason === "tool_use";
const saved = out.content.find((block) => block.type === "tool_use");
const taxId = saved ? saved.input.tax_id : null;
const lineItems = saved && Array.isArray(saved.input.line_items) ? saved.input.line_items : [];
const totalChecked = lineItems.length > 0 && lineItems.reduce((sum, amount) => sum + amount, 0) === saved.input.total; // @sum
return { asked, schema, out, shapeValid, taxId, totalChecked };
`, {
      nullable: branch("s43null", [{ stop_reason: "tool_use", content: [{ type: "tool_use", name: "extract_invoice", input: { tax_id: null, kind: "invoice", total: 48.2, detail: null } }] }]),
      required: branch("s43required", [{ stop_reason: "tool_use", content: [{ type: "tool_use", name: "extract_invoice", input: { tax_id: "000000", kind: "invoice", total: 48.2 } }] }], `
const asked = "Extract invoice 10091. The page has no tax number.";
const schema = {
  type: "object",
  properties: { tax_id: { type: "string" } },
  required: ["tax_id"] // @required
};
const out = await client.messages.create({
  tools: [{ name: "extract_invoice", input_schema: schema }],
  tool_choice: { type: "tool", name: "extract_invoice" },
  messages: [{ role: "user", content: asked }]
});
const shapeValid = out.stop_reason === "tool_use";
const saved = out.content.find((block) => block.type === "tool_use");
const taxId = saved ? saved.input.tax_id : null;
const lineItems = [20, 20];
const lineItemsSum = lineItems.reduce((sum, amount) => sum + amount, 0);
const statedTotal = saved ? saved.input.total : null;
const totalChecked = statedTotal === lineItemsSum;
return { asked, schema, out, shapeValid, taxId, lineItemsSum, statedTotal, totalChecked };
`)
    }),
    "4.4": program(`
const asked = "Read this invoice and give me the date and the tax.";
const documentText = "Invoice 10091. Issued 3 March 2026. Total 48.20 USD.";
const system = "Return the date as YYYY-MM-DD and the tax. Use null when the document does not show a tax.";
const tools = [{ name: "save_invoice", input_schema: { type: "object", properties: { date: { type: "string" }, tax: { type: ["number", "null"] } }, required: ["date", "tax"] } }];
const messages = [{ role: "user", content: documentText }];
const first = await client.messages.create({ max_tokens: 1024, system: system, tools: tools, tool_choice: { type: "tool", name: "save_invoice" }, messages: messages });
const saved = first.content.find((block) => block.type === "tool_use");
const parts = saved.input.date.split("-").map(Number);
const real = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
const dateExists = real.getUTCDate() === parts[2]; // @retry
let result = saved.input;
if (!dateExists) {
  messages.push({ role: "assistant", content: first.content });
  messages.push({ role: "user", content: [{ type: "tool_result", tool_use_id: saved.id, is_error: true, content: saved.input.date + " is not a real date. Read the document again." }] });
  const second = await client.messages.create({ max_tokens: 1024, system: system, tools: tools, tool_choice: { type: "tool", name: "save_invoice" }, messages: messages }); // @retry
  result = second.content.find((block) => block.type === "tool_use").input;
}
const taxIsInDocument = result.tax === null || documentText.indexOf(String(result.tax)) >= 0; // @invent
return { asked, date: result.date, tax: result.tax, accepted: taxIsInDocument };
`, {
      retry: branch("s44retry", [
        { stop_reason: "tool_use", content: [{ type: "tool_use", id: "toolu_44a", name: "save_invoice", input: { date: "2026-02-31", tax: null } }] },
        { stop_reason: "tool_use", content: [{ type: "tool_use", id: "toolu_44b", name: "save_invoice", input: { date: "2026-03-03", tax: null } }] }
      ]),
      invent: branch("s44invent", [
        { stop_reason: "tool_use", content: [{ type: "tool_use", id: "toolu_44c", name: "save_invoice", input: { date: "2026-03-03", tax: 4.2 } }] }
      ])
    }),
    "4.5": program(`
const asked = "Extract 2,000 invoices overnight. Nobody is waiting until morning.";
const invoices = ["invoice-10417", "invoice-10418", "invoice-10419"]; // stands for the 2,000
const batch = invoices.map((id) => ({ custom_id: id, params: { max_tokens: 1024, messages: [{ role: "user", content: "Extract the fields of " + id }] } })); // @batch
const morning = [ // what the batch returned, read the next morning
  { custom_id: "invoice-10417", type: "succeeded" },
  { custom_id: "invoice-10418", type: "errored" },
  { custom_id: "invoice-10419", type: "succeeded" }
];
const failed = morning.filter((item) => item.type !== "succeeded").map((item) => item.custom_id);
const nextBatch = failed.map((id) => ({ custom_id: id, params: { max_tokens: 1024, messages: [{ role: "user", content: "Extract the fields of " + id }] } })); // @slice
return { asked, batchSize: batch.length, failed, nextBatchSize: nextBatch.length };
`, {
      night: branch("s45night", []),
      pr: branch("s45pr", [
        { stop_reason: "end_turn", content: [{ type: "text", text: "Looks good. One issue at line 40: the amount is not checked." }] }
      ], `
const asked = "Comment on the PR. A developer is waiting for the answer.";
const reply = await client.messages.create({ // @sync
  max_tokens: 1024,
  messages: [{ role: "user", content: asked }]
});
const text = reply.content.find((block) => block.type === "text");
return { asked, reply: text ? text.text : "" };
`)
    }),
    "4.6": program(`
const asked = "Review the refund patch. You did not write it. One file at a time.";
const diff = "+ const refund = order.amount; // no limit check";
const history = [
  { role: "user", content: "Write refund() for order 10091, with a limit of 100 USD." },
  { role: "assistant", content: [{ type: "text", text: "Done. refund() checks the 100 USD limit before it sends the money." }] }
];
const same = await client.messages.create({ // @same
  max_tokens: 1024,
  messages: history.concat([{ role: "user", content: asked + "\\n" + diff }])
});
const fresh = await client.messages.create({ // @fresh
  max_tokens: 1024,
  messages: [{ role: "user", content: asked + "\\n" + diff }]
});
const sameText = same.content.find((block) => block.type === "text");
const freshText = fresh.content.find((block) => block.type === "text");
return { asked, sameSession: sameText ? sameText.text : "", freshSession: freshText ? freshText.text : "" };
`, { run: [
  { stop_reason: "end_turn", content: [{ type: "text", text: "Looks correct. The limit is checked." }] },
  { stop_reason: "end_turn", content: [{ type: "text", text: "The 100 USD limit is not checked before the money is sent." }] }
] }),
    "5.1": program(`
const asked = "After 30 turns, the customer asks again: how much was the refund?";
const caseFacts = { refund: "48.20 USD", order_id: "10091", promised: "2026-04-02" }; // @facts
const summary = "The customer is upset about a refund."; // @summary
const order = { id: "10091", status: "issued", amount: "48.20 USD", date: "2026-03-03", promised: "2026-04-02", note: "extra", raw: "html" };
const kept = { order_id: order.id, status: order.status, amount: order.amount, date: order.date, promised: order.promised };
const sent = "case_facts: refund " + caseFacts.refund + ". kept: " + kept.amount + ". summary: " + summary;
const out = await client.messages.create({
  max_tokens: 1024,
  messages: [{ role: "user", content: sent }]
});
const text = out.content.find((block) => block.type === "text");
const reply = text ? text.text : "";
const usesCaseFacts = reply.indexOf(String(caseFacts.refund).split(" ")[0]) >= 0;
const vague = "The refund was about fifty dollars.";
const vagueUsesFacts = vague.indexOf("48.20") >= 0;
return { asked, caseFacts, kept, sent, reply, usesCaseFacts, vague, vagueUsesFacts };
`, {
      run: [{ stop_reason: "end_turn", content: [{ type: "text", text: "The refund is 48.20 USD, promised by 2026-04-02." }] }]
    }),
    "5.2": program(`
const asked = "Cancel my order. I'm Juan Garcia.";
const customers = { "Juan Garcia": ["juan.garcia@a.example", "juan.garcia@b.example"] };
const tools = [{ name: "search_customer" }, { name: "escalate_to_human" }];
const messages = [{ role: "user", content: asked }];
const first = await client.messages.create({ max_tokens: 1024, tools: tools, messages: messages });
const search = first.content.find((block) => block.type === "tool_use" && block.name === "search_customer");
const found = customers[search.input.name] || []; // @identity
messages.push({ role: "assistant", content: first.content });
messages.push({ role: "user", content: [{ type: "tool_result", tool_use_id: search.id, content: JSON.stringify(found) }] });
const second = await client.messages.create({ max_tokens: 1024, tools: tools, messages: messages });
const reply = second.content.find((block) => block.type === "text");
return { asked, found, reply: reply ? reply.text : "" };
`, {
      identity: branch("s52identity", [
        { stop_reason: "tool_use", content: [{ type: "tool_use", id: "toolu_52a", name: "search_customer", input: { name: "Juan Garcia" } }] },
        { stop_reason: "end_turn", content: [{ type: "text", text: "There are two accounts under that name. Which email is yours? I will not cancel until you confirm." }] }
      ]),
      policy: branch("s52policy", [
        { stop_reason: "tool_use", content: [{ type: "tool_use", id: "toolu_52b", name: "lookup_policy", input: { topic: "price matching" } }] },
        { stop_reason: "tool_use", content: [{ type: "tool_use", id: "toolu_52c", name: "escalate_to_human", input: { reason: "policy does not cover competitor matching", requested: "match 40 USD" } }] }
      ], `
const asked = "Match the competitor price of 40 USD.";
const policies = { "price matching": "Price adjustments only on our own site." };
const tools = [{ name: "lookup_policy" }, { name: "escalate_to_human" }];
const messages = [{ role: "user", content: asked }];
const first = await client.messages.create({ max_tokens: 1024, tools: tools, messages: messages });
const lookup = first.content.find((block) => block.type === "tool_use" && block.name === "lookup_policy");
messages.push({ role: "assistant", content: first.content });
messages.push({ role: "user", content: [{ type: "tool_result", tool_use_id: lookup.id, content: policies[lookup.input.topic] || "no policy found" }] }); // @policy
const second = await client.messages.create({ max_tokens: 1024, tools: tools, messages: messages });
const handoff = second.content.find((block) => block.type === "tool_use" && block.name === "escalate_to_human");
return { asked, policy: policies["price matching"], handoff: handoff ? handoff.input : null };
`)
    }),
    "5.3": program(`
const asked = "Write the report on remote work in 2024. Include the academic papers.";
const messages = [{ role: "user", content: "Find academic papers on remote work in 2024." }];
const tools = [{ name: "search_papers" }];
const first = await client.messages.create({ max_tokens: 1024, tools: tools, messages: messages });
const call = first.content.find((block) => block.type === "tool_use");
const failure = { isError: true, errorCategory: "transient", isRetryable: true, description: "search_papers timed out" };
messages.push({ role: "assistant", content: first.content });
messages.push({ role: "user", content: [{ type: "tool_result", tool_use_id: call.id, is_error: true, content: JSON.stringify(failure) }] });
const again = await client.messages.create({ max_tokens: 1024, tools: tools, messages: messages }); // one local retry
const second = again.content.find((block) => block.type === "tool_use");
messages.push({ role: "assistant", content: again.content });
messages.push({ role: "user", content: [{ type: "tool_result", tool_use_id: second.id, is_error: true, content: JSON.stringify(failure) }] });
const packet = { // @packet
  failure: "timeout",
  query: "remote work 2024",
  partial: ["paper A (2024)", "paper B (2024)"],
  alternative: "company reports index"
};
return { asked, attempts: 2, packet: packet };
`, {
      packet: branch("s53packet", [
        { stop_reason: "tool_use", content: [{ type: "tool_use", id: "toolu_53a", name: "search_papers", input: { query: "remote work 2024" } }] },
        { stop_reason: "tool_use", content: [{ type: "tool_use", id: "toolu_53b", name: "search_papers", input: { query: "remote work 2024" } }] }
      ]),
      hidden: branch("s53hidden", [
        { stop_reason: "tool_use", content: [{ type: "tool_use", id: "toolu_53c", name: "search_papers", input: { query: "remote work 2024" } }] },
        { stop_reason: "end_turn", content: [{ type: "text", text: "No research exists on this topic." }] }
      ], `
const asked = "Write the report on remote work in 2024. Include the academic papers.";
const messages = [{ role: "user", content: "Find academic papers on remote work in 2024." }];
const tools = [{ name: "search_papers" }];
const first = await client.messages.create({ max_tokens: 1024, tools: tools, messages: messages });
const call = first.content.find((block) => block.type === "tool_use");
messages.push({ role: "assistant", content: first.content });
messages.push({ role: "user", content: [{ type: "tool_result", tool_use_id: call.id, content: JSON.stringify([]) }] }); // @hidden
const reply = await client.messages.create({ max_tokens: 1024, tools: tools, messages: messages });
const text = reply.content.find((block) => block.type === "text");
return { asked, reply: text ? text.text : "" };
`)
    }),
    "5.4": program(`
const asked = "Where is billing state stored? I asked an hour ago and the chat is huge.";
const scratchpad = [ // @scratch
  "src/billing/store.ts: billing state lives here",
  "refunds/validate.ts:42: the limit is 100 USD"
];
const manifest = { agent: "explorer", state: { store: "src/billing/store.ts", tests: 2 } }; // @manifest
const messages = [{ role: "user", content: "Notes from the last session:\\n" + scratchpad.join("\\n") + "\\nManifest: " + JSON.stringify(manifest) + "\\n\\n" + asked }];
const answer = await client.messages.create({ max_tokens: 1024, messages: messages });
const text = answer.content.find((block) => block.type === "text");
return { asked, scratchpad, manifest, reply: text ? text.text : "" };
`, {
      scratch: branch("s54scratch", [
        { stop_reason: "end_turn", content: [{ type: "text", text: "Billing state is in src/billing/store.ts. The refund limit is 100 USD, at refunds/validate.ts:42." }] }
      ]),
      chat: branch("s54chat", [
        { stop_reason: "end_turn", content: [{ type: "text", text: "Usually the refund rules live in the controller, so check there first." }] }
      ], `
const asked = "Where is billing state stored? I asked an hour ago and the chat is huge.";
const messages = [{ role: "user", content: asked }];
const answer = await client.messages.create({ max_tokens: 1024, messages: messages });
const text = answer.content.find((block) => block.type === "text");
return { asked, reply: text ? text.text : "" };
`)
    }),
    "5.5": program(`
const asked = "Can we stop reviewing vendor B? Overall accuracy is 97%.";
const measured = [ // accuracy measured on 200 labeled documents last month
  { segment: "all documents", accuracy: 0.97 },
  { segment: "vendor B invoices", accuracy: 0.7 } // @segment
];
const threshold = 0.9;
const docs = ["10091", "10088", "receipt-7"];
const queue = [];
for (const id of docs) {
  const turn = await client.messages.create({
    max_tokens: 512,
    tools: [{ name: "report_extraction", input_schema: { type: "object", properties: { total: { type: "string" }, confidence: { type: "number" }, sources_conflict: { type: "boolean" } }, required: ["total", "confidence", "sources_conflict"] } }],
    tool_choice: { type: "tool", name: "report_extraction" },
    messages: [{ role: "user", content: "Extract the total of document " + id + "." }]
  });
  const report = turn.content.find((block) => block.type === "tool_use");
  if (report.input.confidence < threshold || report.input.sources_conflict) queue.push(id); // @queue
}
const stillReview = measured.some((row) => row.accuracy < threshold);
return { asked, measured, queue, stillReview };
`, { run: [
  { stop_reason: "tool_use", content: [{ type: "tool_use", id: "toolu_55a", name: "report_extraction", input: { total: "48.20", confidence: 0.42, sources_conflict: false } }] },
  { stop_reason: "tool_use", content: [{ type: "tool_use", id: "toolu_55b", name: "report_extraction", input: { total: "48.20", confidence: 0.93, sources_conflict: true } }] },
  { stop_reason: "tool_use", content: [{ type: "tool_use", id: "toolu_55c", name: "report_extraction", input: { total: "12.00", confidence: 0.95, sources_conflict: false } }] }
] }),
    "5.6": program(`
const asked = "What is the price per box, and what is the return window?";
const sources = [ // @gap
  { name: "Catalog 2026, table 2", date: "2026-03-01", text: "12 USD per box" },
  { name: "Market report 2022, page 4", date: "2022-11-01", text: "9 USD per box" }
];
const context = sources.map((item) => item.name + " (" + item.date + "): " + item.text).join("\\n");
const system = "Cite the source and date for each figure. If no source says it, say so."; // @both
const answer = await client.messages.create({
  max_tokens: 1024,
  system: system,
  messages: [{ role: "user", content: asked + "\\n\\nSources:\\n" + context }]
});
const text = answer.content.find((block) => block.type === "text");
return { asked, context, reply: text ? text.text : "" };
`, {
      both: branch("s56both", [
        { stop_reason: "end_turn", content: [{ type: "text", text: "Price per box: 12 USD (Catalog 2026, 2026-03-01). The 2022 report says 9 USD, but it is older. Return window: no source says it." }] }
      ]),
      silent: branch("s56silent", [
        { stop_reason: "end_turn", content: [{ type: "text", text: "The price is 9 USD per box. The return window is 30 days." }] }
      ])
    }),
  };
})();

// Shown under the marked line of each example. The code stays English; this text follows the UI language.
CCARF.codeNotes = {
  "1.1": {
    end: "stop_reason, el concepto de esta lección: el bucle termina aquí solo porque el campo vale end_turn. Una despedida en el texto no cierra nada.",
    other: "stop_reason, el concepto de esta lección: si el valor no es tool_use, por ejemplo max_tokens, no se ejecuta una tool cortada.",
  },
  "1.2": {
    spoke: "Hub-and-spoke, el concepto de esta lección: cada Task es un subagente. Solo ve su prompt y no habla con los otros.",
    gap: "El coordinador, el concepto de esta lección: ve que falta una zona y vuelve a encargar solo ese hueco.",
    split: "La partición, el concepto de esta lección: si faltan temas, el fallo es este recorte del coordinador, no del subagente.",
  },
  "1.3": {
    handoff: "El handoff, el concepto de esta lección: las notas completas, con su fuente, se pegan en este prompt. El subagente no ve la otra conversación.",
    missing: "Aquí falta el concepto de la lección. El prompt no trae las notas, así que la síntesis no tiene el dato y lo inventa.",
  },
  "1.4": {
    lock: "Prerrequisito programático, el concepto de esta lección: process_refund se rechaza aquí, en código, mientras no hay un customer_id verificado.",
    handoff: "El handoff, el concepto de esta lección: quien no lee el transcript recibe el id, la causa, el monto y la acción.",
    phrase: "Aquí falta el concepto de la lección. La regla es una frase y no hay cerrojo, así que el reembolso sale.",
  },
  "1.5": {
    pre: "PreToolUse, el concepto de esta lección: este hook lee el monto y bloquea process_refund antes de que la tool corra.",
    post: "PostToolUse, el concepto de esta lección: este hook reescribe la fecha y el estado después de que la tool volvió y antes de que el modelo los lea.",
    nohook: "Aquí falta el concepto de la lección. No hay hook: la regla está en el prompt, así que un reembolso de 620 USD puede salir.",
  },
  "1.6": {
    pass: "Pase por archivo, el concepto de esta lección: cada archivo se revisa solo, sin ver a los demás.",
    chain: "Prompt chaining, el concepto de esta lección: los pasos se conocen antes, y la salida del pase por archivo entra en este pase.",
    adapt: "Descomposición adaptativa, el concepto de esta lección: el plan se arma al ver el legado, no está escrito de antemano.",
  },
  "1.7": {
    resume: "Resume, el concepto de esta lección: se nombra el archivo que cambió para releer solo ese, no el repositorio entero.",
    fork: "fork_session, el concepto de esta lección: otra rama sale del mismo análisis y la sesión original queda intacta.",
    silent: "Aquí falta el concepto de la lección. Se reanuda sin decir que el archivo cambió, y el modelo sigue con el resultado viejo.",
  },
  "2.1": {
    desc: "La descripción de la tool, el concepto de esta lección: dice qué hace, un ejemplo y cuándo no usarla, y por eso el modelo puede elegir.",
    vague: "Aquí falla el concepto de la lección. Las dos descripciones dicen lo mismo, así que la elección queda al azar.",
  },
  "2.2": {
    structured: "Error estructurado, el concepto de esta lección: isError, errorCategory e isRetryable dicen si se reintenta o se explica la regla.",
    vague: "Sin el concepto de la lección. Operation failed no dice si el fallo es transitorio, de permiso o de negocio.",
  },
  "2.3": {
    choice: "tool_choice, el concepto de esta lección: obliga a extract_metadata. No vale contestar con texto ni llamar a otra tool.",
    roles: "La lista de tools del rol, el concepto de esta lección: el sintetizador no tiene web_search, así que no se pone a buscar.",
    auto: "Aquí no se usa el concepto de la lección. tool_choice queda en auto y el modelo contesta con texto.",
  },
  "2.4": {
    token: "Dónde vive cada cosa, el concepto de esta lección: el servidor va en el repo y el token queda como variable, no como secreto commiteado.",
    desc: "La descripción que llega por MCP, el concepto de esta lección: dice que se use en vez de Grep, y esa es la tool que se elige.",
    vague: "Una descripción de una línea, el concepto de esta lección: el agente la ignora y usa Grep, aunque el servidor podría responder.",
  },
  "2.5": {
    grep: "Grep, el concepto de esta lección: busca processRefund en el repo antes de abrir archivos.",
    read: "Read, el concepto de esta lección: abre el archivo de la definición, no todos los que coincidieron.",
    edit: "Edit, el concepto de esta lección: solo cambia la línea si el texto aparece una vez. return null se repite, así que no sirve de ancla.",
  },
  "3.1": {
    scope: "El alcance de CLAUDE.md, el concepto de esta lección: el del repo lo ve quien clona. El de la carpeta personal se queda en tu máquina.",
    personal: "Una regla de equipo, el concepto de esta lección: no va en el archivo personal. Un clon nuevo no vería el logger.",
  },
  "3.2": {
    cmd: "Un comando, el concepto de esta lección: se dispara con /review-pr y el archivo en .claude/commands lo comparte el equipo.",
    skill: "Un skill con context fork, el concepto de esta lección: se usa cuando la tarea lo pide, y el hilo principal solo recibe el resumen.",
  },
  "3.3": {
    paths: "paths, el concepto de esta lección: la regla entra al editar un test de React y no entra al editar el CSS.",
  },
  "3.4": {
    plan: "Plan mode, el concepto de esta lección: muchos archivos y el diseño abierto. Se investiga y se espera aprobación antes de editar.",
    direct: "Ejecución directa, el concepto de esta lección: la causa ya está en el stack trace, así que no hace falta un plan.",
  },
  "3.5": {
    shots: "Ejemplos de entrada y salida, el concepto de esta lección: dos pares fijan el formato que la prosa no lograba fijar.",
    test: "El fallo del test, el concepto de esta lección: vuelve al prompt y dice qué corregir en la vuelta siguiente.",
  },
  "3.6": {
    flags: "-p con JSON y schema, el concepto de esta lección: nadie está en el teclado, así que no pregunta, imprime los hallazgos y termina.",
    fresh: "Otra sesión revisora, el concepto de esta lección: no es la que escribió el parche, así que no defiende su propio razonamiento.",
    nop: "Aquí falta el concepto de la lección. Sin -p el job pregunta qué archivo mirar y se queda esperando.",
  },
  "4.1": {
    criterion: "Un criterio que se puede cumplir o no, el concepto de esta lección: se marca el comentario solo cuando contradice el código.",
    vague: "Sin el concepto de la lección. Sé conservador no se puede marcar como cumplido, y cada corrida reporta un ruido distinto.",
  },
  "4.2": {
    edge: "Few-shot del borde, el concepto de esta lección: cada ejemplo es un caso dudoso, con la decisión y la salida completa.",
    repeat: "Sin el concepto de la lección. Repetir diez veces el caso obvio no enseña dónde se duda.",
  },
  "4.3": {
    schema: "El schema, el concepto de esta lección: tax_id puede ser null, así que la forma se cumple sin inventar un número que la página no tiene.",
    sum: "Esto ya no es el schema. Comprobar que las líneas suman el total es otra capa, en código.",
    required: "Aquí el schema obliga tax_id. Como la página no lo trae, el modelo inventa 000000 para cumplir la forma.",
  },
  "4.4": {
    retry: "El retry con el error concreto, el concepto de esta lección: la fecha 2026-02-31 no existe, y ese error va en el tool_result de la siguiente vuelta.",
    invent: "No aceptar lo que no está en el documento, el concepto de esta lección: el impuesto 4.2 no aparece en la factura, así que no entra.",
  },
  "4.5": {
    batch: "Message Batches, el concepto de esta lección: nadie espera hasta la mañana, así que las 2.000 facturas no van por una llamada síncrona.",
    slice: "Reenviar solo lo que falló, el concepto de esta lección: se mandan otra vez esas facturas, no las 2.000.",
    sync: "Llamada síncrona, el concepto de esta lección: hay alguien esperando el comentario del PR, así que no puede ir en el lote de la noche.",
  },
  "4.6": {
    same: "Misma sesión, el concepto de esta lección: quien escribió el parche recuerda haberlo escrito y tiende a confirmarlo.",
    fresh: "Otra instancia, el concepto de esta lección: revisa solo el diff y no comparte el razonamiento del autor.",
  },
  "5.1": {
    facts: "Case facts, el concepto de esta lección: 48.20 USD va literal en cada prompt, fuera del resumen.",
    summary: "El resumen pierde el número. Un reembolso, dicho así, no puede sustituir a 48.20 USD.",
  },
  "5.2": {
    identity: "No adivinar la cuenta, el concepto de esta lección: hay dos coincidencias, así que no se elige una. Se pide otro dato o se escala.",
    policy: "Escalar cuando la política no cubre el caso, el concepto de esta lección: igualar el precio de un competidor no se inventa como regla.",
  },
  "5.3": {
    packet: "El paquete de fallo, el concepto de esta lección: sube el tipo, la consulta, lo parcial y una alternativa, no un error a secas.",
    hidden: "Sin el concepto de la lección. Una lista vacía sin marcar el fallo se lee como si no hubiera investigación.",
  },
  "5.4": {
    scratch: "El scratchpad, el concepto de esta lección: guarda la ruta exacta. El chat, por grande que sea, no es el estado.",
    manifest: "El manifest, el concepto de esta lección: exporta el estado del agente para retomar sin partir de cero.",
  },
  "5.5": {
    segment: "Medir por segmento, el concepto de esta lección: el 97 % global esconde que las facturas del proveedor B salen mal.",
    queue: "La cola de revisión, el concepto de esta lección: entra la confianza baja y las fuentes en conflicto, no el promedio.",
  },
  "5.6": {
    both: "No sintetizar en silencio, el concepto de esta lección: 12 USD y 9 USD son años distintos, y los dos quedan a la vista.",
    gap: "Si la fuente no lo dice, el concepto de esta lección: la respuesta dice que no está. No rellena el plazo de memoria.",
  },
};
