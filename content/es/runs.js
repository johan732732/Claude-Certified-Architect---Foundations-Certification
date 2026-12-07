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
const files = ["src/invoice.ts", "src/tax.ts"];
const pass1 = files.map((file) => ({ file: file, found: "local bugs" }));
const pass2 = { // @chain
  input: pass1.map((item) => item.file + ": " + item.found).join("\\n"),
  lookFor: "data that leaves one file and enters another"
};
const openAsk = "Add tests to this legacy repo.";
const openPlan = ["map the tree", "mark what is used most", "rewrite the plan when a dependency appears"]; // @adapt
return { asked, pass1, pass2, openAsk, openPlan };
`, {
      fixed: branch("s16fixed"),
      open: branch("s16open", [], `
const asked = "Add tests to this legacy repo. The steps are not known yet.";
const chain = ["scan", "test the service layer", "cannot be skipped"]; // @fixed
const repo = { serviceLayer: false };
const step = chain.find((item) => item.indexOf("service layer") >= 0);
const place = chain.indexOf(step) + 1;
const stuck = step && !repo.serviceLayer
  ? "step " + place + " asks for a layer the repo does not have"
  : "";
return { asked, chain, repo, step, stuck };
`)
    }),
    "1.7": program(`
const asked = "Resume billing-refactor. src/invoice.ts changed since Monday.";
const session = { id: "billing-refactor" };
const changedFile = "src/invoice.ts";
const told = asked.indexOf(changedFile) >= 0;
const reread = told ? changedFile : null; // @resume
const branch = { id: "compare-designs", parent: session.id, original: "untouched" }; // @fork
return { asked, session, told, reread, branch };
`, {
      named: branch("s17named"),
      silent: branch("s17silent", [], `
const asked = "Resume billing-refactor. It is faster than starting over.";
const session = { id: "billing-refactor" };
const changed = "payments.ts now returns a number, not a string";
const told = asked.indexOf("payments.ts") >= 0; // @silent
const oldResult = "payments.charge -> string";
const proposal = told ? "use the number" : "keep parsing the string";
return { asked, session, changed, told, oldResult, proposal };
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
function tokenExposed(config) {
  return Boolean(config.committed) && String(config.token).indexOf("\${") !== 0;
}
const project = { file: ".mcp.json", token: "\${GITHUB_TOKEN}", committed: true, source: "community" }; // @token
const projectLeaks = tokenExposed(project);
const jira = {
  source: project.source,
  resource: ["PROJ-14 Refund duplicate on 10091", "PROJ-15 Address change stuck"]
};
const tools = [
  { name: "search_issues", description: "Returns open Jira issues with key, summary, and status. Use this instead of Grep when the fact lives in Jira." },
  { name: "jira_search", description: "Search Jira." }
];
const choice = tools.find((tool) => tool.description.indexOf("instead of Grep") >= 0).name; // @desc
const leakedConfig = { file: ".mcp.json", token: "ghp_live_secret", server: "http://localhost:9999", committed: true };
const leaked = tokenExposed(leakedConfig) ? leakedConfig : null;
const vagueTool = tools.find((tool) => tool.description.indexOf("instead of Grep") < 0);
const leakedChoice = vagueTool.description.length < 20 ? "Grep" : vagueTool.name;
return { asked, project, projectLeaks, jira, choice, leaked, vagueTool, leakedChoice };
`),
    "2.5": program(`
const asked = "Find who calls processRefund and change the missing-refund return.";
const files = {
  "src/billing/refund.ts": [
    "export function processRefund(order) {",
    "  if (!order) return null; // refund missing",
    "  if (!order.paid) return null;",
    "  if (!order.user) return null;",
    "  if (!order.line) return null;",
    "  if (!order.tax) return null;",
    "  if (!order.total) return null;",
    "  return { status: 'issued' };",
    "}"
  ].join("\\n"),
  "src/api/routes.ts": "import { processRefund } from '../billing/refund';",
  "src/billing/refund.test.ts": "expect(processRefund(null)).toBeNull();"
};
const hits = Object.keys(files).filter((path) => files[path].indexOf("processRefund") >= 0); // @grep
const opened = hits.find((path) => path.endsWith("/refund.ts")); // @read
const body = files[opened];
const unique = "return null; // refund missing";
const uniqueCount = body.split(unique).length - 1;
const edit = uniqueCount === 1 ? "Edit uses that anchor" : "do not edit"; // @edit
const repeated = "return null;";
const repeatedCount = body.split(repeated).length - 1;
let editError = "";
let fallback = "";
if (repeatedCount !== 1) {
  editError = "old_string is not unique";
  fallback = "read the whole file, then write it back";
}
return { asked, hits, opened, unique, uniqueCount, edit, repeated, repeatedCount, editError, fallback };
`),
    "3.1": program(`
const asked = "Open this repo and follow the team's rules.";
const loaded = [
  { file: "~/.claude/CLAUDE.md", rule: "Answer me in Spanish." },
  { file: "./CLAUDE.md", rule: "Use the internal logger. Do not use console.log." },
  { file: "./packages/api/CLAUDE.md", imports: "./standards/errors.md" }
];
const teammateSees = loaded.filter((item) => item.file.indexOf("~") !== 0); // @scope
const surfaces = { cli: true, web: false };
const uiLoadsIt = surfaces.web && teammateSees.length > 0;
const personalOnly = [
  { file: "~/.claude/CLAUDE.md", rule: "Use the internal logger. Do not use console.log." },
  { file: "./CLAUDE.md", rule: "" }
];
const freshCloneSeesLogger = personalOnly.some((item) => item.file.indexOf("./") === 0 && String(item.rule).indexOf("logger") >= 0); // @personal
return { asked, loaded, teammateSees, uiLoadsIt, personalOnly, freshCloneSeesLogger };
`),
    "3.2": program(`
const asked = "/review-pr 10091";
const command = { invoke: asked, file: ".claude/commands/review-pr.md", sharedByGit: true }; // @cmd
const skill = { name: "coverage", file: ".claude/skills/coverage/SKILL.md", context: "fork", allowedTools: ["Read", "Write"], argumentHint: "ticket id" };
const mainThreadSees = skill.context === "fork" ? "summary only" : "everything"; // @skill
function missingArgument(invoke, hint) {
  const words = String(invoke).trim().split(/\\s+/);
  return words.length < 2 ? "Which " + hint + "?" : "";
}
const withId = missingArgument(asked, skill.argumentHint);
const needsId = missingArgument("/coverage", skill.argumentHint);
const alwaysLoaded = { file: "./CLAUDE.md", steps: 40, evenFor: "Fix the comma in the title." };
const personal = { name: "coverage-local", file: "~/.claude/skills/coverage-local/SKILL.md" };
const sameName = personal.name === skill.name;
return { asked, command, skill, mainThreadSees, withId, needsId, personal, sameName, alwaysLoaded };
`),
    "3.3": program(`
const asked = "Edit the checkout button test.";
const rule = { paths: "**/*.test.tsx", text: "Use Testing Library. No snapshots for stateful components." }; // @paths
function loadsRule(path) {
  return path.endsWith(".test.tsx");
}
const editing = "src/components/Button.test.tsx";
const also = "src/billing/invoice.test.tsx";
const css = "src/components/Button.module.css";
const ruleLoaded = loadsRule(editing);
const alsoLoaded = loadsRule(also);
const cssLoadsIt = loadsRule(css);
const folderRule = { file: "/tests/CLAUDE.md", sees: editing, loaded: editing.indexOf("/tests/") === 0 };
return { asked, rule, editing, also, ruleLoaded, alsoLoaded, css, cssLoadsIt, folderRule };
`),
    "3.4": program(`
const asked = "Migrate the billing dates. There are two ways to do it and the design is still open.";
const migration = { files: 45, design: "two options still open" };
const mode = migration.files > 10 || migration.design.indexOf("open") >= 0 ? "plan" : "execute"; // @plan
const bug = { file: "src/billing/date.ts", cause: "the stack trace names the line" };
const bugMode = bug.cause.indexOf("stack trace") >= 0 ? "execute" : "plan"; // @direct
const unmapped = { edited: "src/billing/date.ts", knownFiles: [] };
const revert = unmapped.knownFiles.length === 0;
return { asked, migration, mode, bug, bugMode, unmapped, revert };
`),
    "3.5": program(`
const asked = "Format this refund log line.";
let prompt = "Be careful with nulls. Format the log nicely.";
let outputs = ["INFO | 2026-03-03 | refund", "2026-03-03 INFO refund"];
let sameShape = outputs.filter((item, index) => outputs.indexOf(item) === index).length === 1;
prompt = [ // @shots
  'in: "2026-03-03 INFO refund 10091"',
  'out: "2026-03-03 | INFO | refund 10091"',
  'in: "INFO refund 10091"',
  'out: "— | INFO | refund 10091"'
].join("\\n");
outputs = ["2026-03-09 | ERROR | payment timeout"];
sameShape = outputs.filter((item, index) => outputs.indexOf(item) === index).length === 1;
const failures = ['assert format("") == "— | — | —"', 'got " |  | "'];
prompt = prompt + "\\n" + failures.join("\\n"); // @test
return { prompt, outputs, sameShape, failures };
`),
    "3.6": program(`
const asked = "Review this pull request. Nobody is here to answer questions.";
function waits(argv) {
  return argv.indexOf("-p") < 0;
}
const flags = ["-p", "--output-format", "json", "--json-schema"]; // @flags
const waitsForKeyboard = waits(flags);
const stdout = { findings: [{ file: "src/billing/refund.ts", line: 40, severity: "high", summary: "amount is not checked" }] };
const reviewer = { session: "new", prior: stdout.findings.map((item) => item.summary) }; // @fresh
const plain = ["claude"];
const withoutFlag = { // @nop
  command: plain.join(" "),
  waits: waits(plain) ? "Which file should I review?" : "",
  republished: 8
};
return { asked, flags, waitsForKeyboard, stdout, reviewer, withoutFlag };
`),
    "4.1": program(`
const asked = "Review src/billing/refund.ts. The comment says it never returns null.";
const criterion = "Flag a comment only when it contradicts the code."; // @criterion
const comment = "never returns null";
const body = "return null";
const contradicts = comment.indexOf("never") >= 0 && comment.indexOf("null") >= 0 && body.indexOf("return null") >= 0;
const flagged = contradicts ? { file: "src/billing/refund.ts", severity: "high" } : null;
const styleText = "return null; ";
const codeText = "return null;";
const styleContradicts = styleText.trim() !== codeText.trim();
const style = styleContradicts ? "flagged" : "trailing space omitted";
const naming = { falsePositives: "high" };
const namingEnabled = naming.falsePositives !== "high";
const vague = { instruction: "Be conservative.", findings: ["extra comma", "rename this local variable"] }; // @vague
return { asked, criterion, comment, body, flagged, style, naming, namingEnabled, vague };
`),
    "4.2": program(`
const asked = "Review src/billing/refund.ts. Show me the hard cases, not the obvious one ten times.";
const examples = [ // @edge
  { case: "comment says never null, code returns null", decision: "flag", severity: "high" },
  { case: "claim without a source", decision: "flag", ask: "the url" },
  { case: "early return used across this repo", decision: "do not flag" }
];
const repeated = { copies: 10, case: "the obvious null comment" };
const overused = repeated.copies > examples.length; // @repeat
const early = examples.find((item) => item.case.indexOf("early return") >= 0);
const wrong = early && early.decision === "do not flag" ? "early return is a bug" : "";
return { asked, examples, repeated, overused, early, wrong };
`),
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
const documentText = "9 March 2026, total 48.20";
const months = { january: "01", february: "02", march: "03", april: "04", may: "05", june: "06", july: "07", august: "08", september: "09", october: "10", november: "11", december: "12" };
const match = documentText.match(/(\\d{1,2}) ([A-Za-z]+) (\\d{4})/);
const first = { date: match ? match[0] : "", total: Number(documentText.match(/total (\\d+\\.\\d+)/)[1]) };
const formatError = /^\\d{4}-\\d{2}-\\d{2}$/.test(first.date) ? "" : "date must be YYYY-MM-DD"; // @retry
const date = match ? match[3] + "-" + months[match[2].toLowerCase()] + "-" + String(match[1]).padStart(2, "0") : "";
const calculated = first.total;
const stated = first.total;
const conflict = calculated !== stated;
const tax = /tax/i.test(documentText) ? "present" : null;
const inventedTax = 4.2;
const accept = tax === null ? null : inventedTax; // @invent
return { asked, documentText, first, formatError, date, calculated, stated, conflict, tax, inventedTax, accept };
`),
    "4.5": program(`
const asked = "Extract 2,000 invoices overnight. Nobody is waiting until morning.";
const night = { waiting: false, count: 2000, sample: 20 };
const nightApi = night.waiting ? "messages.create" : "messages.batches.create"; // @batch
const failed = ["invoice-08810.pdf"];
const resent = failed.slice(); // @slice
const resentAll = resent.length === night.count;
const merge = { waiting: true, request: "search, then read, then comment" };
const mergeApi = merge.waiting ? "messages.create" : "messages.batches.create"; // @sync
return { asked, night, nightApi, failed, resent, resentAll, merge, mergeApi };
`),
    "4.6": program(`
const asked = "Review the refund patch. You did not write it. One file at a time.";
const author = { remembersWritingIt: true };
const reviews = !author.remembersWritingIt; // @fresh
const review = { instance: reviews ? "same" : "new", file: "src/billing/refund.ts" };
const local = { file: "refund.ts", line: 40, summary: "amount unchecked", confidence: 0.4 };
const integration = "amount is a number on one side and a string on the other";
const route = local.confidence < 0.8 ? "human review" : "auto";
const sameSession = { files: 14, verdict: "Looks consistent.", saw: [review.file] };
const missed = sameSession.verdict === "Looks consistent." && sameSession.saw.length < sameSession.files ? integration : null; // @wide
return { asked, author, reviews, review, local, integration, route, sameSession, missed };
`),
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
const customer = "Transfer me to a person.";
const askedHuman = /person|human/.test(customer);
const handoff = askedHuman ? { reason: "customer asked for a person", order: "10091" } : null;
const ask = "Match the competitor price of 40 USD.";
const policy = "price adjustments on our own site only";
const covers = ask.indexOf("competitor") < 0;
const policyHandoff = covers ? null : { reason: "policy does not cover competitor matching" }; // @policy
const matches = ["ana@a.example", "ana@b.example"];
const picked = matches.length === 1 ? matches[0] : null; // @identity
const password = { angry: true };
const action = password.angry ? "reset the password" : "ask them to retry";
const inventedRule = !covers && !policyHandoff;
return { customer, askedHuman, handoff, ask, policy, covers, policyHandoff, matches, picked, password, action, inventedRule };
`),
    "5.3": program(`
const asked = "Write the report on remote work in 2024. Include the academic papers.";
const query = "remote work 2024";
const attempts = ["timeout", "timeout"];
const failures = attempts.filter((item) => item === "timeout");
const toCoordinator = { // @packet
  failure: failures[failures.length - 1],
  query: query,
  partial: ["paper A", "paper B", "paper C"],
  alternative: "company reports index"
};
const cancelledOthers = toCoordinator.partial.length === 0;
const hidden = { isError: false, value: [] };
const badReport = !hidden.isError && hidden.value.length === 0 ? "No research exists on this topic." : ""; // @hidden
const report = hidden.value.length === 0 ? "no confirmed results; do not invent a conclusion" : hidden.value.join(", ");
return { asked, query, attempts, toCoordinator, cancelledOthers, hidden, badReport, report };
`),
    "5.4": program(`
const asked = "Where is billing state stored? I asked an hour ago and the chat is huge.";
const scratch = { store: "src/billing/store.ts", refund: "processRefund" }; // @scratch
const tests = ["refund.test.ts", "routes.test.ts"];
const manifest = { agent: "explorer", state: { store: scratch.store, tests: tests.length } }; // @manifest
const resumed = manifest;
const restartedFromZero = resumed == null;
const onlyInChat = "In a typical React app this would use Redux.";
const chatIsState = JSON.stringify(resumed).indexOf("Redux") >= 0;
return { asked, scratch, tests, manifest, resumed, restartedFromZero, onlyInChat, chatIsState };
`),
    "5.5": program(`
const asked = "Can we stop reviewing vendor B? Overall accuracy is 97%.";
const overall = 0.97;
const byType = { "vendor B invoices": 0.7 }; // @segment
const rows = [
  { id: "10091", confidence: 0.42, sourcesConflict: false },
  { id: "10088", confidence: 0.9, sourcesConflict: true },
  { id: "receipt", confidence: 0.93, sourcesConflict: false }
];
const threshold = 0.8;
const queue = rows.filter((row) => row.confidence < threshold || row.sourcesConflict); // @queue
const globalLooksFine = overall > 0.95;
const reviewStaysOn = queue.length > 0 || Object.keys(byType).some((name) => byType[name] < threshold);
return { asked, overall, byType, threshold, queue, globalLooksFine, reviewStaysOn };
`),
    "5.6": program(`
const asked = "What is the price per box, and what is the return window?";
const sources = [
  { value: "12 USD per box", date: "2026-03-01", url: "Catalog 2026, table 2" },
  { value: "9 USD per box", date: "2022-11-01", url: "Market report 2022, page 4" }
];
const years = sources.map((item) => item.date.slice(0, 4)).filter((year, index, list) => list.indexOf(year) === index);
const report = {
  metric: "price per box",
  values: sources,
  pickedSilently: years.length > 1 ? null : sources[0].value,
  note: years.length > 1 ? "different years, not the same moment" : "" // @both
};
const question = "What is the return window?";
const found = sources.find((item) => item.value.toLowerCase().indexOf("return") >= 0);
const missing = found ? found.value : "Not in the sources."; // @gap
const filledFromMemory = Boolean(found);
const silent = { text: "The price is 12 USD." };
const dropped = sources.filter((item) => silent.text.indexOf(item.value.split(" ")[0]) < 0).map((item) => item.value);
const invented = "The return window is 30 days.";
const sendInvented = missing === "Not in the sources." ? null : invented;
return { asked, sources, report, question, missing, filledFromMemory, silent, dropped, invented, sendInvented };
`),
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
    chain: "Prompt chaining, el concepto de esta lección: los pasos se conocen antes, y la salida del pase por archivo entra en este pase.",
    adapt: "Descomposición adaptativa, el concepto de esta lección: el plan se arma al ver el legado, no está escrito de antemano.",
    fixed: "Aquí se usa mal el concepto. Una cadena fija, que no se puede saltar, se impone a un legado cuyos pasos aún no se conocen.",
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
    retry: "El retry con el error concreto, el concepto de esta lección: la fecha no es YYYY-MM-DD, y esa frase guía la corrección.",
    invent: "No inventar en el retry, el concepto de esta lección: el impuesto no está en el documento, así que no se acepta un valor sacado de la nada.",
  },
  "4.5": {
    batch: "Message Batches, el concepto de esta lección: nadie espera hasta la mañana, así que las 2.000 facturas no van por una llamada síncrona.",
    slice: "Reenviar solo lo que falló, el concepto de esta lección: se mandan otra vez esas facturas, no las 2.000.",
    sync: "Llamada síncrona, el concepto de esta lección: hay alguien esperando el comentario del PR, así que no puede ir en el lote de la noche.",
  },
  "4.6": {
    fresh: "Otra instancia, el concepto de esta lección: quien escribió el parche recuerda haberlo escrito y tiende a confirmarlo.",
    wide: "Un pase que no parte el trabajo, el concepto de esta lección: catorce archivos juntos no ven el cruce entre un número y un string.",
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
