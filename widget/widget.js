// Embeddable JSCAD chatbot widget.
// Usage on any page:
//   <script src="https://your-backend.example.com/widget/widget.js"
//           data-api-url="https://your-backend.example.com/api/chat"></script>
(function () {
  const scriptTag = document.currentScript;
  const API_URL = scriptTag?.dataset.apiUrl || new URL("/api/chat", scriptTag.src).toString();

  const WIDGET_CSS = `
    :host, * { box-sizing: border-box; font-family: system-ui, -apple-system, sans-serif; }
    .jc-bubble {
      position: fixed; bottom: 20px; right: 20px; z-index: 999999;
      width: 56px; height: 56px; border-radius: 50%; border: none;
      background: #1f6feb; color: #fff; font-size: 24px; cursor: pointer;
      box-shadow: 0 4px 12px rgba(0,0,0,0.25);
    }
    .jc-bubble:hover { background: #185ec9; }
    .jc-panel {
      position: fixed; bottom: 88px; right: 20px; z-index: 999999;
      width: 340px; max-width: calc(100vw - 40px); height: 460px; max-height: calc(100vh - 120px);
      background: #fff; border-radius: 12px; box-shadow: 0 8px 30px rgba(0,0,0,0.3);
      display: flex; flex-direction: column; overflow: hidden;
    }
    .jc-header {
      background: #1f6feb; color: #fff; padding: 12px 14px;
      display: flex; justify-content: space-between; align-items: center; font-weight: 600;
    }
    .jc-close { background: none; border: none; color: #fff; font-size: 20px; cursor: pointer; line-height: 1; }
    .jc-messages { flex: 1; overflow-y: auto; padding: 12px; display: flex; flex-direction: column; gap: 8px; background: #f7f8fa; }
    .jc-msg { max-width: 85%; padding: 8px 12px; border-radius: 10px; font-size: 14px; line-height: 1.4; white-space: pre-wrap; }
    .jc-user { align-self: flex-end; background: #1f6feb; color: #fff; }
    .jc-assistant { align-self: flex-start; background: #e9ebf0; color: #1a1a1a; }
    .jc-input-row { display: flex; border-top: 1px solid #e0e0e0; }
    .jc-input-row input { flex: 1; border: none; padding: 12px; font-size: 14px; outline: none; }
    .jc-input-row button { border: none; background: #1f6feb; color: #fff; padding: 0 16px; cursor: pointer; font-size: 14px; }
    .jc-input-row button:hover { background: #185ec9; }
  `;

  const host = document.createElement("div");
  host.id = "jscad-chatbot-widget";
  document.body.appendChild(host);
  const shadow = host.attachShadow({ mode: "open" });

  shadow.innerHTML = `
    <style>${WIDGET_CSS}</style>
    <button class="jc-bubble" aria-label="Open JSCAD assistant">💬</button>
    <div class="jc-panel" hidden>
      <div class="jc-header">
        <span>JSCAD Assistant</span>
        <button class="jc-close" aria-label="Close">&times;</button>
      </div>
      <div class="jc-messages"></div>
      <form class="jc-input-row">
        <input type="text" placeholder="Ask about JSCAD..." autocomplete="off" />
        <button type="submit">Send</button>
      </form>
    </div>
  `;

  const bubble = shadow.querySelector(".jc-bubble");
  const panel = shadow.querySelector(".jc-panel");
  const closeBtn = shadow.querySelector(".jc-close");
  const messagesEl = shadow.querySelector(".jc-messages");
  const form = shadow.querySelector(".jc-input-row");
  const input = shadow.querySelector("input");

  const history = [];

  bubble.addEventListener("click", () => {
    panel.hidden = !panel.hidden;
    if (!panel.hidden) input.focus();
  });
  closeBtn.addEventListener("click", () => (panel.hidden = true));

  function addMessage(role, text) {
    const el = document.createElement("div");
    el.className = `jc-msg jc-${role}`;
    el.textContent = text;
    messagesEl.appendChild(el);
    messagesEl.scrollTop = messagesEl.scrollHeight;
    return el;
  }

  if (messagesEl.children.length === 0) {
    addMessage("assistant", "Hi! I'm the JSCAD assistant. Ask me anything about building models with JSCAD.");
  }

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const text = input.value.trim();
    if (!text) return;
    input.value = "";
    input.disabled = true;

    addMessage("user", text);
    history.push({ role: "user", content: text });
    const pending = addMessage("assistant", "Thinking...");

    try {
      const res = await fetch(API_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: history }),
      });
      if (!res.ok) throw new Error(`Request failed (${res.status})`);
      const data = await res.json();
      pending.textContent = data.reply;
      history.push({ role: "assistant", content: data.reply });
    } catch (err) {
      pending.textContent = "Sorry, something went wrong. Please try again.";
      console.error("jscad-chatbot:", err);
    } finally {
      input.disabled = false;
      input.focus();
    }
  });
})();
