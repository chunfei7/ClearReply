/* One AI mode on the website (20 Nov 2026): the specialist team (multi-agent-v2). The one-call analysis ("single")
   stays in the backend for the evaluation scripts and for Staff Practice, whose fictional cases the team cannot
   run; no screen offers it any more. ?workflow=multi-agent-v1 still opens the older router demo for developers. */
const workflowParam = new URLSearchParams(location.search).get("workflow");
const staffPractice = new URLSearchParams(location.search).get("staff-practice") === "1";
const workflowId = staffPractice ? "single" : workflowParam === "multi-agent-v1" ? "multi-agent-v1" : "multi-agent-v2";
const multiAgentMode = workflowId !== "single";
/* Display-only English labels; the original Chinese field name stays visible. Data values are unchanged. */
const EN_LABELS = {"下单时间": "Order time", "不良反应工单": "Adverse reaction ticket", "不适部位": "Affected area", "买家昵称": "Customer nickname", "买家留言": "Customer note", "产品批次号": "Product batch no.", "付款时间": "Payment time", "任务状态": "Task status", "会话ID": "Conversation ID", "使用商品": "Product used", "关联工单号": "Linked ticket no.", "关联订单号": "Linked order no.", "内容类型": "Content type", "创建时间": "Created", "包裹类型": "Parcel type", "单价(元)": "Unit price (CNY)", "原订单物流单号": "Original tracking no.", "发出商品名称": "Item sent", "发出商品货号": "Item sent SKU", "发货仓": "Dispatch warehouse", "发货仓库": "Dispatch warehouse", "发货时间": "Dispatch time", "发送方": "Sender", "发送时间": "Sent", "售后原因": "After-sales reason", "售后退货工单": "Return ticket", "商品名称": "Product name", "商品货号": "Product SKU", "处理人": "Handler", "处理方案": "Resolution", "完成时间": "Completed", "实付金额(元)": "Amount paid (CNY)", "客诉加急": "Complaint escalated", "工单号": "Ticket no.", "工单状态": "Ticket status", "工单类型": "Ticket type", "年龄": "Age", "店铺": "Store", "快递公司": "Carrier", "打款类型": "Payment type", "支付宝实名": "Alipay name", "支付宝账号": "Alipay account", "收货市": "Delivery city", "收货省": "Delivery province", "数量": "Quantity", "是否停用": "Stopped using", "是否就医": "Sought medical care", "是否异常": "Exception flagged", "消息序号": "Message no.", "物流单号": "Tracking no.", "物流工单": "Logistics ticket", "用后多久出现": "Onset after use", "症状描述": "Symptoms", "相关物流单号": "Related tracking no.", "签收建议": "Delivery advice", "类型": "Type", "线下打款工单": "Offline payment ticket", "聊天记录": "Chat record", "肤质": "Skin type", "补发换货工单": "Replacement ticket", "补发物流单号": "Replacement tracking no.", "角色": "Role", "订单": "Order", "订单号": "Order no.", "订单实付(元)": "Order paid (CNY)", "订单状态": "Order status", "赠品": "Free gift", "转账状态": "Transfer status", "退款编号": "Refund no.", "退款金额(元)": "Refund amount (CNY)", "退款问题类型": "Refund issue type", "退货原因": "Return reason", "退货物流单号": "Return tracking no.", "问题包裹物流单号": "Problem parcel tracking no.", "问题类型": "Issue type", "买家": "Customer", "客服": "Agent", "系统推送": "System message"};
/* One language at a time: 中文 shows the original field name; English shows the English name with the Chinese on hover. */
const EXTRA_LABELS = { Submitted: ["Submitted", "提交时间"], Order: ["Order", "订单"], Ticket: ["Ticket", "工单"] };
function bilingualLabel(key) {
  if (EXTRA_LABELS[key]) return esc(L(...EXTRA_LABELS[key]));
  const en = EN_LABELS[key];
  if (LANG === "zh" || !en) return esc(key);
  return `<span title="${esc(key)}">${esc(en)}</span>`;
}

let dataset,
  activeCase,
  activeTab = "customer";

const aiByCase = new Map();
/* Staff view: a demo chat is marked "示例 / Sample"; the note about competition data is for reviewers. */
function plainScene(s) {
  if (typeof DEV_VIEW !== "undefined" && DEV_VIEW) return s;
  const t = String(s || "").replace(/\s*·\s*非赛题数据/, "");
  return t === "示例" ? L("Sample", "示例") : t;
}
const imagesByCase = new Map();
/* Scoring owners from the Step 16 handoff (shown on the 12 development cases). */
const CASE_OWNERS = {
  S00001: "Chunfei", S00003: "Chunfei", S00006: "Chunfei", S00010: "Chunfei", S00024: "Chunfei", S00034: "Chunfei",
  S00002: "Youxuan", S00005: "Youxuan", S00015: "Youxuan", S00022: "Youxuan", S00029: "Youxuan", S00044: "Youxuan",
};
const developmentCases = new Set([
  "S00001", "S00002", "S00003", "S00005", "S00006", "S00010",
  "S00015", "S00022", "S00024", "S00029", "S00034", "S00044",
]);

function loadCaseImages(caseId) {
  if (!["S00001", "S00006", "S00034"].includes(caseId) || imagesByCase.has(caseId)) return;
  imagesByCase.set(caseId, { loading: true });
  fetch(`/api/case-images?case_id=${encodeURIComponent(caseId)}`, { cache: "no-store" })
    .then(async response => {
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || L("Image validation failed", "图片校验失败"));
      imagesByCase.set(caseId, result);
    })
    .catch(() => imagesByCase.set(caseId, { error: "preview-unavailable" }))
    .finally(() => {
      if (activeCase?.id !== caseId) return;
      document.querySelectorAll("[data-image-message]").forEach(node => {
        node.innerHTML = attachmentPreview(caseId, node.dataset.imageMessage);
      });
      if (activeTab === "files") renderContext();
    });
}

/* Section 4: show whether the model actually received this image, and what it read from it. */
function imageAiNote(caseId, messageId) {
  const data = aiByCase.get(caseId)?.data;
  if (!data || !Array.isArray(data.images_sent)) return "";
  const sent = data.images_sent.find((item) => item.message_id === messageId);
  if (!sent) return `<p class="image-ai-note not-sent">${L("Not sent to the AI in this analysis.", "本次分析未将此图片发送给 AI。")}</p>`;
  const reading = (data.analysis?.evidence || []).find((item) => item.id === messageId)?.supports;
  return `<p class="image-ai-note" title="SHA-256 ${esc(String(sent.sha256))}">${(typeof DEV_VIEW !== 'undefined' && DEV_VIEW) ? `${L("Sent to the AI as an image in this analysis", "本次分析已将此图片发送给 AI")}${reading ? "<br>" : ""}` : ""}${reading ? `${L("AI reading — check it against the image:", "AI 的解读（请对照图片核实）：")} ${esc(reading)}` : ""}</p>`;
}

function aiImages(result) {
  const images = Array.isArray(result.images_sent) ? result.images_sent : [];
  if (!images.length) return "";
  const rows = images.map((item) => {
    const reading = (result.analysis?.evidence || []).find((e) => e.id === item.message_id)?.supports;
    return `${L("Message", "消息")} ${item.message_id}: ${item.synthetic ? L("synthetic test image", "合成测试图片") : L("image", "图片")}, SHA-256 ${String(item.sha256).slice(0, 12)}…, ${Math.round((item.bytes || 0) / 1024)} KB${reading ? ` — ${L("AI reading:", "AI 解读：")} ${reading}` : ""}`;
  });
  return `<section class="ai-section ai-images"><h4>${L("Images the AI received", "AI 收到的图片")}</h4>${aiList(rows)}<p class="ai-muted">${L("The model received the image pixels, not just a file name. A synthetic image is a test condition, not customer evidence; check the AI reading against the picture.", "模型收到的是图片像素本身，而不只是文件名。合成图片是测试条件，不是客户证据；请对照图片核实 AI 的解读。")}</p></section>`;
}

function attachmentPreview(caseId, messageId) {
  const state = imagesByCase.get(caseId);
  const image = state?.images?.find(item => item.message_id === messageId);
  if (image) return `<figure><img class="att-img" src="${esc(image.url)}" alt="${L("Synthetic test image for", "合成测试图片：")} ${esc(caseId)}" title="${L("Click to enlarge", "点击放大")}">${imageAiNote(caseId, messageId)}</figure>`;
  return `<div class="file-placeholder">${esc(state?.loading ? L("Loading verified image…", "正在加载已校验的图片…") : state?.error === "preview-unavailable" ? L("Synthetic preview unavailable. Start or restart scripts/backend.py and refresh.", "合成图片预览不可用。请启动或重启 scripts/backend.py 后刷新。") : state?.error || L("Original image not included in the supplied data", "提供的数据中不包含原始图片"))}</div>`;
}

const $ = (id) => document.getElementById(id);

const esc = (value) =>
  String(value ?? "").replace(
    /[&<>"']/g,
    (ch) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
      })[ch],
  );

let sources = [];

/* Evidence links: every ID the AI cites opens the matching case record, and each record shows
   whether the model could see it at the analysis point (display only). */
function evidenceKey(record) {
  return String(record.message_id || record["订单号"] || record["工单号"]);
}

function caseRecordById(id) {
  if (!activeCase) return null;
  return [...(activeCase.messages || []), ...(activeCase.orders || []), ...(activeCase.tickets || [])]
    .find((r) => evidenceKey(r) === String(id)) || null;
}

function evidenceRef(id, result = {}) {
  const toolRecord = result.mcp_demo?.tool_call?.result?.record;
  if (toolRecord?.evidence_id === id) return sourceButton({...toolRecord, message_id: id, _sheet: "Synthetic MCP refund", _row: toolRecord.recorded_at}, String(id));
  const record = caseRecordById(id);
  if (record) return sourceButton(record, String(id)) + kindTag(record);
  const knowledge = (result.knowledge_sources || []).some((k) => k.evidence_id === id);
  return `<strong>${esc(id)}</strong> <span class="ai-muted">${knowledge ? L("(public knowledge source — see Retrieved knowledge)", "（公开知识来源——见“检索到的知识”）") : L("(no matching record in this case — check before relying on it)", "（本案例中没有对应记录——使用前请核实）")}</span>`;
}

const SNAPSHOT_FIELDS = new Set(["订单状态", "工单状态", "任务状态", "转账状态", "退款状态"]);

/* Item 3: say plainly what is missing, excluded by the analysis point, or only a snapshot. */
function availabilityBox(c) {
  const ids = aiByCase.get(c.id)?.data?.visible_evidence_ids;
  const seen = (list) => (Array.isArray(ids) ? ` · ${L("seen by AI:", "AI 已查看：")} ${list.filter((r) => ids.includes(evidenceKey(r))).length}` : "");
  const orders = c.orders || [], tickets = c.tickets || [], attachments = c.attachments || [];
  const items = [
        orders.length ? `${L("Orders: linked", "订单：已关联")} ${orders.length}${seen(orders)}` : L("Orders: none linked in the supplied records", "订单：提供的记录中没有关联订单"),
    tickets.length ? `${L("Service tickets: linked", "服务工单：已关联")} ${tickets.length}${seen(tickets)}` : L("Service tickets: none linked in the supplied records", "服务工单：提供的记录中没有关联工单"),
    attachments.length ? `${L("Attachments: referenced", "附件：引用")} ${attachments.length} · ${L("original files are not included in the supplied data", "提供的数据中不包含原始文件")}` : L("Attachments: none referenced in this conversation", "附件：本对话未引用附件"),
    L("Order and ticket statuses: final workbook snapshot, not the status at the time of each message", "订单和工单状态：工作簿中的最终快照，不是每条消息发送时的状态"),
    L("Not supplied: live carrier tracking events, approved store policy, complete product catalogue", "未提供：实时物流轨迹、经批准的店铺政策、完整产品目录"),
  ];
  return `<section class="availability-box"><h4>${L("Data availability", "数据可用性")}</h4><ul>${items.map((t) => `<li>${esc(t)}</li>`).join("")}</ul></section>`;
}

function aiLimits(result) {
  const c = activeCase || {};
  const ids = result.visible_evidence_ids;
  const lines = [];
  if (Array.isArray(ids)) {
    for (const [list, label, zh] of [[c.messages, "message", "条消息"], [c.orders, "order", "个订单"], [c.tickets, "service ticket", "个服务工单"]]) {
      const n = (list || []).filter((r) => !ids.includes(evidenceKey(r))).length;
      if (n) lines.push(L(`${n} ${label}${n > 1 ? "s" : ""} after the analysis point — not seen by the AI`, `分析时间点之后有 ${n} ${zh}——AI 未查看`));
    }
  }
  if ((c.attachments || []).length) lines.push(L("Original attachment files are not included in the supplied data", "提供的数据中不包含原始附件文件"));
  const limits = (result.data_limitations || []).filter((t) => !t.startsWith("Scenario labels")).map(tx);
  if (!lines.length && !limits.length) return "";
  return `<section class="ai-section ai-limits"><h4>${L("What this analysis could not see", "本次分析看不到的信息")}</h4>${aiList([...lines, ...limits])}</section>`;
}

/* Item 2: label every source by what it can establish. */
function sourceKind(record) {
  if (record.message_id !== undefined) {
        if (record["角色"] === "买家") return ["customer", L("Customer's account · unverified", "客户陈述 · 未经核实"), L("What the customer says. It shows what they report, not independent confirmation.", "客户所说的内容，只代表客户的陈述，不是独立核实。")];
    if (record["角色"] === "客服") return ["agent", L("Agent statement · not verified policy", "客服陈述 · 非已核实政策"), L("What a staff member said. Not approved policy, authorisation or proof of eligibility.", "客服说过的话，不代表经批准的政策、授权或资格证明。")];
    return ["system", L("System message", "系统消息"), L("Automated platform message.", "平台自动发送的消息。")];
  }
  return ["record", L("Recorded data", "记录数据"), L("Order or ticket data recorded in the workbook. Status fields are final snapshots.", "工作簿中记录的订单或工单数据。状态字段为最终快照。")];
}

function kindTag(record) {
  const [cls, label, title] = sourceKind(record);
  // Customer and agent message labels are hidden (2 Oct 2026); order, ticket and system labels stay.
  if (cls === "customer" || cls === "agent") return "";
  return `<span class="kind-tag ${cls}" title="${esc(title)}">${esc(label)}</span>`;
}

function aiSeenBadge(record) {
  const ids = aiByCase.get(activeCase?.id)?.data?.visible_evidence_ids;
  if (!Array.isArray(ids)) return "";
  return ids.includes(evidenceKey(record))
        ? `<span class="seen-badge seen">${L("Seen by AI", "AI 已查看")}</span>`
    : `<span class="seen-badge not-seen" title="${L("This record is later than the point the analysis used, or its details were excluded at that point.", "此记录晚于分析所用的时间点，或其详情在该时间点被排除。")}">${L("Not seen by AI · after the analysis point", "AI 未查看 · 晚于分析时间点")}</span>`;
}

function sourceButton(record, label = L("View source", "查看来源")) {
  if (!(typeof DEV_VIEW !== 'undefined' && DEV_VIEW)) return "";      // the raw source row is a reviewer detail
  const index = sources.push(record) - 1;

  return `
    <button class="evidence-link" data-source="${index}">
      ${esc(label)} · ${esc(record._sheet)}:${record._row}
    </button>
  `;
}

function showSource(record) {
  $("source-title").textContent = record._sheet;

  $("source-location").textContent =
    `${dataset.report.sourceName} · ${L("Excel row", "Excel 第")} ${record._row}${L("", " 行")}`;

  $("source-fields").innerHTML = Object.entries(record)
    .filter(([k]) => !k.startsWith("_"))
    .map(
      ([key, value]) => `
        <div>
          <dt>${bilingualLabel(key)}</dt>
          <dd>
            ${value === null ? ((typeof DEV_VIEW !== 'undefined' && DEV_VIEW) ? L("— (empty in source)", "—（源数据为空）") : "—") : esc(value)}
          </dd>
        </div>
      `,
    )
    .join("");

  $("source-dialog").showModal();
}

function caseRiskClass(c) {
  const kinds = typeof riskSignals === "function" ? riskSignals(c).map((s) => s.kind) : [];
  const top = typeof RISK_ORDER !== "undefined" ? RISK_ORDER.find((k) => kinds.includes(k)) : kinds[0];
  return top ? `risk-${top}` : "";
}

function renderList() {
  const query = $("search").value.trim().toLowerCase();
  const scene = $("scene").value;

  const devOnly = !staffPractice && $("dev-only")?.checked;
  const aiBadge = (id) => {
    const status = aiByCase.get(id)?.status;
    return status === "loading" ? `<em class="ai-badge loading">${L("Analysing", "分析中")}</em>`
      : status === "success" ? `<em class="ai-badge ready">${L("AI ready", "AI 就绪")}</em>` : "";
  };
  const riskOnly = $("risk-only")?.checked;
  const cases = dataset.cases.filter(
    (c) =>
      (!devOnly || developmentCases.has(c.id)) &&
      (!riskOnly || riskSignals(c).length > 0) &&
      (typeof window.inboxFilter !== "function" || window.inboxFilter(c)) &&
      (!scene || c.scene === scene) &&
      (!query ||
        [
          c.id,
          c.buyer,
          c.scene,
          c.subscene,
          ...c.orders.map((o) => o["订单号"]),
          ...c.tickets.map((t) => t["工单号"]),
        ]
          .join(" ")
          .toLowerCase()
          .includes(query)),
  );

  $("count").textContent = cases.length;

  $("case-list").innerHTML = cases.length
    ? cases
        .map(
          (c) => `
              <button
                class="case-button ${activeCase?.id === c.id ? "active" : ""} ${caseRiskClass(c)}"
                data-case="${c.id}"
                aria-pressed="${activeCase?.id === c.id}"
              >
                <span class="case-avatar" aria-hidden="true">${esc(Array.from(String(tx(c.buyer) || "?"))[0])}</span>
                <span class="case-body">
                  <span class="case-top">
                    <strong>${esc(tx(c.buyer))}</strong>
                    <time>${esc(String(c.messages[c.messages.length - 1]?.["发送时间"] || "").slice(5, 16))}</time>
                  </span>
                  <span class="case-preview">${esc(c.messages[0].message_text)}</span>
                  <span class="case-tags"><span class="case-id">${esc(c.id)}</span>${riskSignals(c).slice(0, 4).map((s) => `<i class="rdot ${s.kind}" title="${esc(typeof riskKindLabel === "function" ? riskKindLabel(s.kind, true) : s.kind)}"></i>`).join("")}${developmentCases.has(c.id) && !staffPractice ? `<em class="dev-badge" title="${(typeof DEV_VIEW !== 'undefined' && DEV_VIEW) ? `${L("Development case for evaluation", "用于评估的开发案例")} · ${esc(CASE_OWNERS[c.id] || "")}` : L("The AI team can analyse this chat", "AI 团队可以分析这个会话")}">${(typeof DEV_VIEW !== 'undefined' && DEV_VIEW) ? L("Dev", "开发") : L("Can analyse", "可分析")}</em>` : ""}${aiBadge(c.id)}${window.inboxTracked?.has(c.id) ? `<em class="trk-badge" title="${L("On the follow-up board", "已在跟进看板")}">${L("Following", "跟进中")}</em>` : ""}<span class="case-meta-text">${esc(plainScene(label(c.subscene || c.scene)))}</span></span>
                </span>
              </button>
            `,
        )
        .join("")
    : `
        <p class="empty">
          ${L("No matching conversations. Try another name or ID.", "没有匹配的会话。请换一个姓名或编号。")}
        </p>
      `;
}

function renderCase(id) {
  // Redrawing the case that is already open (a result arrived, the language changed) keeps the chat where the agent
  // scrolled it; only opening a different case starts at the top (5 Oct 2026).
  const keepScroll = activeCase?.id === id ? $("messages").scrollTop : 0;
  activeCase = dataset.cases.find((c) => c.id === id);

  if (!activeCase) return;
  scheduleAutoAnalyse(id);

  sources = [];

  const c = activeCase;
  loadCaseImages(c.id);
  if (typeof window.patternBanner === "function") window.patternBanner(c.id);      // cross-chat signals (specialist-team mode only)
  if (typeof window.recoveryBanner === "function") window.recoveryBanner(c.id);    // how the chat ended (specialist-team mode only)

  const aiState = aiByCase.get(c.id);

  // Development cases have configured time-aware cutoffs.
  const aiEnabled = (c.mcp_demo || staffPractice || developmentCases.has(c.id));

  let analyseLabel = L("Analyse Case", "分析案例");

  if (aiState?.status === "loading") {
    analyseLabel = L("Analysing…", "正在分析…");
  } else if (aiState?.status === "success") {
    analyseLabel = L("Analyse Again", "重新分析");
  }

  $("case-header").innerHTML = `
    <div class="case-header-main">

      <div>

        <div class="header-line">
          <h2>${esc(tx(c.buyer))}</h2>
          <span class="tag">${esc(plainScene(label(c.subscene)))}</span>
        </div>

        <p title="${esc(tx(c.messages[0]["店铺"]))}">
          <span>${esc(c.id)} · ${c.messages.length} ${L("messages", "条消息")}</span>${c.orders[0] ? `<span class="hdr-order" title="${esc(L("Linked order", "关联订单"))} ${esc(c.orders[0]["订单号"])} · ${esc(L("status is the final workbook snapshot", "状态为工作簿最终快照"))}">${esc(c.orders[0]["商品名称"])} · ¥${esc(c.orders[0]["实付金额(元)"])} · ${esc(c.orders[0]["订单状态"])}${c.orders.length > 1 ? ` · +${c.orders.length - 1}` : ""}</span>` : ""}
        </p>

      </div>


      <div class="analyse-actions"><button
        class="analyse-button${aiState?.status === "success" ? " again" : ""}"
        data-analyse-case="${esc(c.id)}"
        ${!aiEnabled || aiState?.status === "loading" ? "disabled" : ""}
        title="${
          aiEnabled
            ? L("Analyse this case with Qwen", "使用 Qwen 分析此案例")
            : L("AI analysis is available for development cases only", "AI 分析仅对开发案例开放")
        }"
      >
        ${analyseLabel}
      </button>${analyseExtras(c.id)}</div>

    </div>
  `;

  $("messages").innerHTML = c.messages
    .map(
      (m) => `
          <article
            class="message ${m["角色"] === "客服" ? "agent" : ""}"
            id="message-${esc(m.message_id)}"
          >

            <div class="message-meta">
              <strong>${bilingualLabel(m["角色"])}</strong>
              <time>${esc(m["发送时间"])}</time>${kindTag(m)}${aiSeenBadge(m)}
            </div>


            <div class="bubble">

              ${esc(m.message_text)}

              ${
                m.image_path
                  ? `
                    <div class="attachment-note" data-image-message="${esc(m.message_id)}">
                      ${attachmentPreview(c.id, m.message_id)}
                    </div>
                  `
                  : ""
              }

            </div>


            ${sourceButton(m, L("Message evidence", "消息证据"))}

          </article>
        `,
    )
    .join("");

  $("messages").scrollTo({ top: keepScroll, behavior: "instant" });
  // Day separators and the cut-off line are added a moment later and change the height, so set it once more.
  if (keepScroll) requestAnimationFrame(() => requestAnimationFrame(() => { if (activeCase?.id === id) $("messages").scrollTo({ top: keepScroll, behavior: "instant" }); }));

  $("context-summary").innerHTML = `
    <div id="plugin-strip" class="plugin-strip"></div>
  `; // Topic is in the case header; record counts are in the Records tab (4 Oct 2026).

  $("file-count").textContent = c.attachments.length
    ? `(${c.attachments.length})`
    : "";

  renderContext();
  renderList();
}

function fields(record, names) {
  return `
    <dl>
      ${names
        .filter((k) => record[k] !== undefined)
        .map(
          (k) => `
              <div>
                <dt>${bilingualLabel(k)}</dt>
                <dd>
                  ${record[k] === null ? `<span class="blank-value">${((typeof DEV_VIEW !== 'undefined' && DEV_VIEW) ? L("— (blank in source)", "—（源数据为空）") : "—")}</span>` : esc(record[k])}${SNAPSHOT_FIELDS.has(k) ? ` <span class="snapshot-tag" title="${L("Final value recorded in the workbook, not the status at the time of each message", "工作簿中记录的最终值，不是每条消息发送时的状态")}">${L("final snapshot", "最终快照")}</span>` : ""}
                </dd>
              </div>
            `,
        )
        .join("")}
    </dl>
  `;
}

function aiList(items) {
  if (!items || !items.length) {
    return `
      <p class="ai-muted">
        ${L("None identified.", "未发现。")}
      </p>
    `;
  }

  return `
    <ul class="ai-list">
      ${items
        .map(
          (item) => `
              <li>${esc(item)}</li>
            `,
        )
        .join("")}
    </ul>
  `;
}

function renderAiAssist() {
  const state = aiByCase.get(activeCase.id);

  // Not analysed yet (or stopped): check for a free, unchanged saved result.
  if (!state || state.status === "stopped") {
    if (activeCase.mcp_demo || staffPractice || developmentCases.has(activeCase.id)) restoreSaved(activeCase.id);
    return `
      <div class="ai-intro">
        ${state?.status === "stopped" ? `<p class="notice">${(typeof DEV_VIEW !== 'undefined' && DEV_VIEW) ? L("Analysis stopped. If the request had already reached Qwen, it may still finish on the server and be billed; the result is then saved and shown here for free next time.", "已停止分析。如果请求已经发送到 Qwen，它可能仍会在服务器上完成并计费；完成后结果会被保存，下次可在此免费显示。") : L("Analysis stopped.", "已停止分析。")}</p>` : ""}

        

        <h3>
          ${L("AI case assistance", "AI 案例辅助")}
        </h3>

        <p>
          ${L("Analyse this case using only the evidence available at the configured point in the customer journey.", "只使用客户旅程中设定时间点之前可用的证据来分析此案例。")}
        </p>


        ${
          (activeCase.mcp_demo || staffPractice || developmentCases.has(activeCase.id))
            ? `
              <button
                class="analyse-button"
                data-analyse-case="${esc(activeCase.id)}"
              >
                ${L("Analyse Case", "分析案例")}
              </button>
            `
            : `
              <p class="ai-muted">
                ${L("AI analysis is available for development cases only.", "AI 分析仅对开发案例开放。")}
              </p>
            `
        }


        <div class="ai-human-note">
          ${L("AI suggestion · human review required", "AI 建议 · 需人工复核")}
        </div>

      </div>
    `;
  }

  // Loading
  if (state.status === "loading") {
    return `
      <div class="ai-loading">

        <div class="spinner"></div>

        <h3>
          ${L("Analysing case…", "正在分析案例…")}
        </h3>

        <div class="ai-progress" data-started="${Number(state.startedAt) || Date.now()}"></div>
        <button type="button" class="stop-analysis" data-stop-case="${esc(activeCase.id)}">■ ${L("Stop analysis", "停止分析")}</button>

        <p>
          ${L("No reply will be sent automatically.", "不会自动发送任何回复。")}
        </p>

      </div>
    `;
  }

  // Error
  if (state.status === "error") {
    return `
      <div class="ai-error">

        <strong>
          ${L("Analysis failed", "分析失败")}
        </strong>

        <p>
          ${esc(state.error)}
        </p>

        <p class="ai-muted">${L("No reply was sent and no action was executed.", "未发送任何回复，也未执行任何操作。")}${state.runId ? ` ${L("Failure log: run", "失败日志：运行")} ${esc(state.runId)}${L(". If a model call had already completed, its token use is recorded there.", "。如果已有模型调用完成，其 token 用量记录在该日志中。")}` : ""}</p>

        <button
          class="analyse-button"
          data-analyse-case="${esc(activeCase.id)}"
        >
          ${L("Try Again", "重试")}
        </button>

      </div>
    `;
  }

  // Success
  const result = state.data || {};

  const a = result.analysis || {};

  const intent = a.intent || {};
  const emotion = a.emotion || {};
  const risk = a.potential_risk || {};
  const priority = a.service_priority || {};
  const actions = a.suggested_action || {};

  const evidence = Array.isArray(a.evidence) ? a.evidence : [];

  const warnings = Array.isArray(result.validation_warnings)
    ? result.validation_warnings
    : [];

  const usage = result.usage || {};

  return `
    <div class="ai-result">


      <div class="ai-result-header">

        <div>
          <span class="eyebrow">
            ${L("QWEN ANALYSIS", "QWEN 分析")}
          </span>

          <h3>${L("Case assistance", "案例辅助")}</h3>
        </div>

        <span class="ai-review-badge">${L("Human review required", "需人工复核")}</span>

      </div>


      ${typeof aiSnapshot === "function" ? aiSnapshot(a) : ""}${aiRiskAlert(a)}${reuseBanner(result)}<section class="ai-section attention-summary"><h4>${L("What needs attention now?", "现在需要关注什么？")}</h4><p>${esc(a.outstanding_issue || a.customer_concern || L('Review the evidence before choosing an action.', '请先核对证据再决定如何处理。'))}</p><h5>${L("Recommended next steps", "建议的下一步")}</h5>${aiList(actions.steps)}<h5>${L("Still needs checking", "仍需核实")}</h5>${aiList(actions.verification_needed)}<p class="ai-muted">${L("AI suggestions — verify against the evidence below.", "以上为 AI 建议——请对照下方证据核实。")}</p><button type="button" class="jump-to-reply">${L("Go to reply draft ↓", "前往回复草稿 ↓")}</button> <button type="button" class="track-followup">${L("Track follow-up", "加入跟进")}</button> <span class="track-status" role="status"></span></section>${aiImages(result)}${aiLimits(result)}<p class="details-divider">${L("Full analysis details", "完整分析详情")} <span>· ${L("includes the points summarised above", "包含上方摘要中的要点")}</span></p>

      <section class="ai-section">

        <h4>${L("Customer concern", "客户关切")}</h4>

        <p>
          ${esc(a.customer_concern)}
        </p>

      </section>


      <section class="ai-section">

        <div class="ai-section-title">

          <h4>${L("Intent", "意图")}</h4>

          <span class="ai-label">
            ${esc(intent.label)}
          </span>

        </div>

        <p>
          ${esc(intent.explanation)}
        </p>

      </section>


      <section class="ai-section">

        <div class="ai-section-title">

          <h4>${L("Emotion", "情绪")}</h4>

          <span class="ai-level ${esc(emotion.intensity)}">
            ${esc(emotion.label)}
          </span>

        </div>

        <p>
          ${esc(emotion.explanation)}
        </p>

      </section>


      <section class="ai-section">

        <h4>${L("Outstanding issue", "未解决的问题")}</h4>

        <p>
          ${esc(a.outstanding_issue)}
        </p>

      </section>


      <section class="ai-section">

        <div class="ai-section-title">

          <h4>${L("Potential risk", "潜在风险")}</h4>

          <span class="ai-level ${esc(risk.level)}">${esc(tx(risk.level))}</span>

        </div>

        <p>
          ${esc(risk.explanation)}
        </p>


        <h5>${L("Risk signals", "风险信号")}</h5>

        ${aiList(risk.triggers)}

      </section>


      <section class="ai-section"><h4>${L('Retrieved knowledge', '检索到的知识')}</h4><p>${esc(tx(result.retrieval?.reason || 'Retrieval off for this result.'))}</p>
        ${(result.knowledge_sources || []).map(k => `<p>${k.url && /^https:\/\/(www\.lorealparis\.com\.au|[a-z0-9.-]+\.gov\.cn)\//.test(k.url) ? `<a href="${esc(k.url)}" target="_blank" rel="noopener noreferrer">${esc(k.evidence_id)} · ${esc(k.title)}</a>` : esc(k.title)}</p><p>${esc(k.text)}</p><small>${esc(k.limitations)}</small>`).join('')}
      </section>

      <section class="ai-section">
        <div class="ai-section-title"><h4>${L('Service priority', '服务优先级')}</h4><span class="ai-level ${esc(priority.level || 'unknown')}">${esc(priority.level ? tx(priority.level) : L('Not assessed', '未评估'))}</span></div>
        <p>${esc(priority.explanation || L('This older result has no separate priority rating. Run a new analysis to assess it.', '这个较早的结果没有单独的优先级评级。请重新分析以评估。'))}</p>
        <p>${L('Supporting evidence:', '支持证据：')} ${(priority.evidence_ids || []).length ? priority.evidence_ids.map((id) => evidenceRef(id, result)).join(' ') : L('Not available', '无')}</p>
        <small>${L("Suggested urgency for human review, not a response-time guarantee.", "供人工复核参考的建议紧急程度，并非响应时限承诺。")}</small>
      </section>

      <section class="ai-section">

        <h4>${L("Suggested actions", "建议的处理步骤")}</h4>

        ${aiList(actions.steps)}


        <h5>${L("Verification needed", "需要核实")}</h5>

        ${aiList(actions.verification_needed)}

      </section>


      <section class="ai-section">

        <h4>${L("Editable draft reply", "可编辑的回复草稿")}</h4>

        <textarea
          id="ai-draft-reply"
          data-translation-key="${esc(activeCase.id)}"
          class="ai-draft"
          rows="7"
        >${esc(a.draft_reply)}</textarea>

        <p class="ai-muted">
          ${L("Review and edit before sending.", "发送前请审阅并修改。")}
        </p>

      </section>


      <section class="ai-section">

        <h4>${L("Evidence", "证据")}</h4>


        ${
          evidence.length
            ? evidence
                .map(
                  (item) => `
                    <div class="ai-evidence-row">

                      ${evidenceRef(item.id, result)}

                      <p>
                        ${esc(item.supports)}
                      </p>

                    </div>
                  `,
                )
                .join("")
            : `
              <p class="ai-muted">
                ${L("No evidence returned.", "未返回证据。")}
              </p>
            `
        }

      </section>


      <section class="ai-section">

        <h4>${L("Missing information", "缺失信息")}</h4>

        ${aiList(a.missing_information)}

      </section>


      <section class="ai-section">

        <h4>${L("Safety notes", "安全提示")}</h4>

        ${aiList(a.safety_notes)}

      </section>


      <div class="ai-meta">

        <div>
          <span>${L("Model", "模型")}</span>

          <strong>
            ${esc(result.model)}
          </strong>
        </div>


        <div>
          <span>${L("Cutoff", "分析时间点")}</span>

          <strong>
            ${esc(result.cutoff_time)}
          </strong>
        </div>


        <div>
          <span>${L("Tokens", "Token 用量")}</span>

          <strong>
            ${usageSummary(result)}
          </strong>
        </div>

      </div>


      <div
        class="ai-validation ${warnings.length ? "warning" : "ok"}"
      >

        ${
          warnings.length
            ? `
              <strong>
                ${L("Evidence validation warnings", "证据校验警告")}
              </strong>

              ${aiList(warnings.map(tx))}
            `
            : `
              <strong>
                ${L("Evidence ID validation passed", "证据编号校验通过")}
              </strong>

              <span>
                ${L("Every cited evidence ID exists in the supplied case context.", "所有引用的证据编号都存在于本案例的上下文中。")}
              </span>
            `
        }

      </div>


    </div>
  `;
}

function renderContext() {
  const c = activeCase;

  if (!c) return;

  document
    .querySelectorAll("[data-tab]")
    .forEach((b) =>
      b.setAttribute("aria-selected", String(b.dataset.tab === activeTab)),
    );

  // AI tab
  if (activeTab === "ai") {
    $("context-body").innerHTML = renderAiAssist();
    if (document.getElementById("ai-draft-reply")) mountHumanReview(activeCase.id, aiByCase.get(activeCase.id)?.data || {});

    $("context-body").scrollTop = 0;

    return;
  }

  let html = c.warnings
    .map(
      (w) => `
          <div class="notice">
            ${esc(tx(w))}
          </div>
        `,
    )
    .join("");

  // Records
  if (activeTab === "records") {
    html += availabilityBox(c);
    html += `
      <h3>${L("Linked order", "关联订单")}</h3>
    `;

    html += c.orders.length
      ? c.orders
          .map(
            (o) => `
                <section class="record-card">

                  <div class="record-type">
                    ${L("ORDER", "订单")} · ${esc(o["订单号"])} ${kindTag(o)}${aiSeenBadge(o)}
                  </div>

                  <h3>
                    ${esc(o["商品名称"])}
                  </h3>

                  ${fields(o, [
                    "订单状态",
                    "实付金额(元)",
                    "数量",
                    "快递公司",
                    "物流单号",
                    "买家留言",
                  ])}

                  ${sourceButton(o)}

                </section>
              `,
          )
          .join("")
      : `
          <p class="empty">
            ${L("No linked order in the supplied records.", "提供的记录中没有关联订单。")}
          </p>
        `;

    html += `
      <h3>${L("Service tickets", "服务工单")}</h3>
    `;

    html += c.tickets.length
      ? c.tickets
          .map(
            (t) => `
                <section class="record-card">

                  <div class="record-type">
                    ${esc(t["工单号"])} ${kindTag(t)}${aiSeenBadge(t)}
                  </div>

                  <h3>
                    ${esc(t._sheet)}
                  </h3>

                  ${fields(t, [
                    "工单状态",
                    "任务状态",
                    "处理人",
                    "售后原因",
                    "退款问题类型",
                    "退款金额(元)",
                    "转账状态",
                    "问题类型",
                    "处理方案",
                    "症状描述",
                    "是否停用",
                    "是否就医",
                    "退货原因",
                    "创建时间",
                    "完成时间",
                  ])}

                  ${sourceButton(t)}

                </section>
              `,
          )
          .join("")
      : `
          <p class="empty">
            ${L("No linked service ticket in the supplied records.", "提供的记录中没有关联服务工单。")}
          </p>
        `;

    html += `
      <p class="empty">
        ${((typeof DEV_VIEW !== 'undefined' && DEV_VIEW) ? L("Statuses are the workbook’s recorded snapshot. They are not reconstructed as of each chat message.", "状态为工作簿记录的快照，并未按每条聊天消息的时间还原。") : "")}
      </p>
    `;
  }

  // Timeline
  else if (activeTab === "timeline") {
    html += `
      <p class="empty">
        ${((typeof DEV_VIEW !== 'undefined' && DEV_VIEW) ? L("Chronological source events. A blank completion date does not establish resolution.", "按时间排列的源事件。完成时间为空并不代表问题已解决。") : "")}
      </p>
      <p class="kind-legend">${kindTag({})} ${L("order or ticket data", "订单或工单数据")}</p>
    `;

    html += c.timeline
      .map(
        (e) => `
            <article class="timeline-event">

              <time>
                ${esc(e.time)}
              </time>

              <h3>
                ${String(e.title).split(" · ").map(bilingualLabel).join(" · ")} ${kindTag(e.source)}
              </h3>

              <p>
                ${esc(e.detail)}
              </p>

              ${sourceButton(e.source)}

            </article>
          `,
      )
      .join("");
  }

  // Files
  else {
    html += c.attachments.length
      ? `
          <div class="notice rv">
            ${L("Approved synthetic fixtures are shown where bound at the evaluation cutoff. Originals remain unavailable. No image observations or OCR results have been inferred.", "在评估时间点已绑定的、经批准的合成图片会显示在此。原始图片仍不可用。未推断任何图片观察或 OCR 结果。")}
          </div>

          ${c.attachments
            .map(
              (a) => `
                  <section class="record-card">

                    ${attachmentPreview(c.id, a.messageId)}

                    <h3 class="filename">
                      ${esc(a.path.split("/").pop())}
                    </h3>

                    <p class="filename rv">
                      ${esc(a.path)}
                    </p>

                    ${fields(
                      {
                        Submitted: a.time,
                        Order: a.orderId,
                        Ticket: a.ticketId,
                      },
                      ["Submitted", "Order", "Ticket"],
                    )}

                    ${sourceButton(
                      c.messages.find((m) => m.message_id === a.messageId),
                      L("Attachment reference", "附件引用"),
                    )}

                  </section>
                `,
            )
            .join("")}
        `
      : `
          <p class="empty">
            ${L("No attachments referenced in this conversation.", "本对话未引用附件。")}
          </p>
        `;
  }

  $("context-body").innerHTML = html;
  $("context-body").scrollTop = 0;
}

/* Free lookup of an unchanged earlier result (no Qwen call). Reuse is decided by the backend fingerprint. */
const savedChecks = new Map();
function savedAnalysis(caseId) {
  if (caseId === "DEMO-MCP-REFUND") return Promise.resolve(null);
  if (!savedChecks.has(caseId)) {
    savedChecks.set(caseId, fetch(`/api/saved-analysis?case_id=${encodeURIComponent(caseId)}&mode=${staffPractice ? "staff" : "case"}&workflow=${workflowId}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => (d?.available ? d.result : null))
      .catch(() => null));
  }
  return savedChecks.get(caseId);
}

function showResult(caseId, result, keepTab = false) {
  aiByCase.set(caseId, { status: "success", data: result });
  if (activeCase?.id !== caseId) return;
  const tab = activeTab;
  renderCase(caseId);
  activeTab = keepTab ? tab : "ai";
  renderContext();
}

/* Every run started from the website is a practice run: it may reuse saved results and logs outside evaluation.
   Official runs are made by the evaluation scripts only. */
function practiceRun() {
  return true;
}

/* Step 17b: optional knowledge lookup (public rules). Off by default; not offered in staff practice. */
function ragOn() {
  return !staffPractice && document.getElementById("rag-run")?.checked === true;
}

function restoreSaved(caseId) {
  if (!practiceRun() || ragOn()) return;
  savedAnalysis(caseId).then((result) => {
    if (result && (!aiByCase.has(caseId) || aiByCase.get(caseId).status === "stopped")) showResult(caseId, result, true);
  });
}

function reuseBanner(result) {
  if (result.workflow?.id === "multi-agent-v2") {
    const w = result.workflow;
    const specialists = (w.specialists || []).map((s) => {
      const tools = (s.tools_called || []).map((t) => esc(t.tool)).join(", ") || L("no tool calls", "未调用工具");
      const flags = [s.urgent ? L("urgent", "紧急") : "", s.needs_staff ? L("needs staff", "需人工") : ""].filter(Boolean).join(" · ");
      return `<li><strong>${esc(L(s.name, s.name_zh))}</strong>${s.grown ? ` <em class="grown-tag">${L("grown from recurring questions", "由重复问题生成")}</em>` : ""} · ${esc(s.issue_type || "")}${flags ? ` · <em>${esc(flags)}</em>` : ""}<br><small>${L("Tools", "工具")}: ${tools}</small></li>`;
    }).join("");
    const gb = w.grown_before;
    const beforeNote = gb ? `<p class="growth-note">${L(`When this chat first came in, no specialist covered “${gb.label}” and the generalist answered it. This time a specialist grown from chats like it took it.`, `这个会话第一次进来时，“${gb.label}”还没有专员负责，由通用专员回答。这一次由从同类会话生成的专员处理。`)} <a href="overview.html#ov-growth-card">${L("See before and after on the Team board →", "到团队看板查看前后对比 →")}</a></p>` : "";
    const g = w.growth;
    const growthNote = !g ? "" : g.covered
      ? `<p class="growth-note">${L(`“${g.label}” already has a specialist or a draft waiting for a manager.`, `“${g.label}”已有专员或待经理审核的草稿。`)}</p>`
      : `<p class="growth-note">${L(`No specialist covers this yet, so the generalist answered. Counted as “${g.label}”: ${g.count} of ${g.threshold} conversations before a new specialist is proposed.`, `目前没有专员负责这类问题，由通用专员回答。已记为“${g.label}”：${g.count}/${g.threshold} 个会话，满 ${g.threshold} 个后提议新增专员。`)}${g.ready ? ` <a href="overview.html#ov-growth">${L("Ready: open the Team board to draft one →", "已达到数量：到团队看板生成专员 →")}</a>` : ""}</p>`;
    const added = (w.routing?.specialists || []).filter((s) => s.added_by === "fixed rule").map((s) => esc(s.reason)).join(" ");
    return (typeof checkedForYou === "function" ? checkedForYou(result) : "") + `<details class="agent-details"><summary>${L("How the AI team worked on this case", "AI 团队如何处理本案例")}</summary><section class="agent-workflow-banner"><strong>${L("Specialist team (Qwen-Agent): orchestrator → specialists → combine → staff review", "专员团队（Qwen-Agent）：协调 → 专员 → 汇总 → 人工审核")}</strong><ul>${specialists}</ul>${growthNote}${beforeNote}${added ? `<p>${added}</p>` : ""}<p>${esc(w.specialists?.length)} ${L("specialists", "位专员")} · ${esc(w.calls)} ${L("model calls", "次模型调用")} · ${esc(result.usage?.total_tokens)} tokens · ${esc(result.elapsed_seconds)}s</p><p>${result.reuse?.reused ? L("Reused saved result · 0 new model calls · 0 new tokens. Figures above describe the original run.", "复用已保存结果 · 新增0次模型调用 · 新增0 token。上方数据为原运行数据。") : result.reuse ? L("New analysis saved for reuse.", "新分析已保存，可复用。") : ""}</p>${result.reuse ? `<button type="button" data-analyse-case="${esc(activeCase.id)}" data-fresh>${L("Run fresh analysis", "重新运行分析")}</button>` : ""}<p>${L("DEMO- records are synthetic. Human approval required. No customer message or business action executed.", "DEMO- 开头的记录为模拟数据。需人工批准，不会发送客户消息或执行业务操作。")}</p></section></details>`;
  }
  if (result.workflow?.id === "multi-agent-v1") {
    const route = result.workflow.routing;
    return `<section class="agent-workflow-banner"><strong>Experimental: Orchestrator → ${esc(route.agent)}${result.mcp_demo ? " → MCP lookup" : ""} → staff review</strong><p>${esc(route.reason)} · ${esc(result.workflow.calls)} model calls · ${esc(result.usage?.total_tokens)} tokens · ${esc(result.elapsed_seconds)}s</p><p>${result.reuse?.reused ? L("Reused saved result · 0 new model calls · 0 new tokens. Figures above describe the original run.", "复用已保存结果 · 新增0次模型调用 · 新增0 token。上方数据为原运行数据。") : result.reuse ? L("New analysis saved for reuse.", "新分析已保存，可复用。") : ""}</p>${result.reuse ? `<button type="button" data-analyse-case="${esc(activeCase.id)}" data-fresh>${L("Run fresh analysis", "重新运行分析")}</button>` : ""}<p>Human approval required. No customer message or business action executed.</p></section>`;
  }
  const r = result.reuse;
  if (!r) return "";
  const when = r.saved_utc
        ? new Date(r.saved_utc).toLocaleString(locale(), { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
    : L("unknown time", "未知时间");
  if (!r.reused) {
    const log = result.log_mode === "official" ? L(" Official run · log saved in evaluation/runs.", "正式运行 · 日志保存在 evaluation/runs。") : result.log_mode === "practice" ? L(" Practice run · log saved outside evaluation.", "练习运行 · 日志保存在 evaluation 之外。") : "";
    return `<div class="reuse-banner"><strong>${L("New analysis · saved for reuse", "新分析 · 已保存以便复用")}</strong><p>${L("Run", "运行")} ${esc(result.run_id)} · ${esc(when)}${L(".", "。")}${log}${L(" Reopening this case in practice mode shows this result free while the evidence, prompts, pipeline code and model settings stay unchanged.", "在证据、提示词、分析代码和模型设置不变的情况下，练习模式下重新打开此案例会免费显示该结果。")}</p></div>`;
  }
  const original = r.original_total_tokens != null ? ` · ${L("the original run used", "原运行用量")} ${esc(r.original_total_tokens)} tokens` : "";
  return `<div class="reuse-banner reused"><strong>${L("Reused saved result · no new Qwen tokens", "复用已保存的结果 · 未产生新的 Qwen token")}</strong><p>${L("Analysed", "分析于")} ${esc(when)} · ${L("run", "运行")} ${esc(r.original_run_id)}${original}${L(". Evidence, prompts, pipeline code and model settings are unchanged since then.", "。此后证据、提示词、分析代码和模型设置均未改变。")}</p><button type="button" class="fresh-analysis" data-analyse-case="${esc(activeCase.id)}" data-fresh>${L("Run fresh analysis", "重新运行分析")}</button></div>`;
}

/* Section 9: plain-language usage. Cost appears only when the team has entered prices in .env. */
let priceConfig = null;
fetch("/api/health").then((r) => (r.ok ? r.json() : null)).then((h) => { priceConfig = h?.price || null; }).catch(() => {});

function usageSummary(result) {
  const u = result.usage || {};
  const n = (value) => (typeof value === "number" ? value.toLocaleString(locale()) : L("unknown", "未知"));
  const calls = result.review?.passes;
  const parts = [`${L("input", "输入")} ${n(u.input_tokens)}`, `${L("output", "输出")} ${n(u.output_tokens)}`];
  if (calls) parts.push(L(`${calls} model call${calls > 1 ? "s" : ""}`, `${calls} 次模型调用`));
  if (typeof result.elapsed_seconds === "number") parts.push(`${result.elapsed_seconds} ${L("s", "秒")}`);
  let cost = "";
  if (priceConfig && typeof u.input_tokens === "number" && typeof u.output_tokens === "number") {
    const value = (u.input_tokens * priceConfig.input_per_million + u.output_tokens * priceConfig.output_per_million) / 1e6;
    cost = `<br><small>≈ ${esc(priceConfig.currency)} ${value.toFixed(4)} · ${L("estimate from the price set in .env", "根据 .env 中设置的价格估算")}</small>`;
  }
  const incomplete = u.complete === false ? `<br><small>${L("Some usage was not reported; the true total may be higher.", "部分用量未上报，实际总量可能更高。")}</small>` : "";
  if (result.reuse?.reused) {
    return `${L("0 new", "新增 0")} <small>(${L("reused · original run", "复用 · 原运行")} ${n(u.total_tokens)}: ${esc(parts.join(" · "))})</small>${cost}`;
  }
  return `${n(u.total_tokens)} <small>(${esc(parts.join(" · "))})</small>${cost}${incomplete}`;
}

/* Section 5: put this case on the follow-up board, pre-filled from the AI suggestion. Staff decide the rest. */
document.addEventListener("click", async (event) => {
  const button = event.target.closest(".track-followup");
  if (!button || !activeCase) return;
  const result = aiByCase.get(activeCase.id)?.data || {};
  const a = result.analysis || {};
  const ids = [...((a.service_priority || {}).evidence_ids || []), ...((a.potential_risk || {}).evidence_ids || [])];
  const evidence = [...new Set(ids)].filter((id) => staffPractice || caseRecordById(id));
  const statusEl = button.parentElement.querySelector(".track-status");
  const label = button.textContent;
  let done = false;
  button.disabled = true;
  button.textContent = L("Adding…", "正在加入…");
  try {
    const response = await fetch("/api/followups/create", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        case_id: activeCase.id,
        reason: a.outstanding_issue || a.customer_concern || L("Follow-up needed", "需要跟进"),
        ai_priority: (a.service_priority || {}).level || null,
        ai_risk: (a.potential_risk || {}).level || null,
        evidence_ids: evidence,
        run_id: result.run_id || "",
        next_action: document.getElementById("human-next-action")?.value || "",
      }),
    });
    const data = await response.json().catch(() => ({}));
    done = response.ok || response.status === 409;
    if (done) {
      button.textContent = response.ok ? L("✓ Tracked", "✓ 已加入跟进") : L("✓ Already tracked", "✓ 已在跟进看板");
      window.refreshFollowupIsland?.();
      // Go to the team board, where the new card is highlighted (3 Oct 2026).
      const caseId = activeCase.id;
      setTimeout(() => { location.href = `followups.html?focus=${encodeURIComponent(caseId)}`; }, 700);
    }
    if (response.ok) window.showToast?.(L("Added to the follow-up board · opening the board…", "已加入跟进看板 · 正在打开看板…"));
    statusEl.innerHTML = response.ok
            ? L('Added to the <a href="followups.html">follow-up board</a> · nothing sent or executed.', '已加入<a href="followups.html">跟进看板</a> · 未发送或执行任何内容。')
      : response.status === 409
        ? L('Already on the <a href="followups.html">follow-up board</a>.', '该案例已在<a href="followups.html">跟进看板</a>上。')
        : esc(data.error || L("Could not add to the follow-up board. Restart the backend if this persists.", "无法加入跟进看板。如果问题持续，请重启后端。"));
  } catch (_) {
    statusEl.textContent = L("Cannot reach the ClearReply backend.", "无法连接清答后端。");
  } finally {
    if (!done) { button.disabled = false; button.textContent = label; }
  }
});

const pendingAnalyses = new Set();

/* Guard against double clicks: one request per case at a time (the backend also refuses duplicates). */
async function analyseCase(button, fresh = false, auto = false) {
  const caseId = activeCase.id;
  if (pendingAnalyses.has(caseId)) return;
  pendingAnalyses.add(caseId);
  try {
    await analyseCaseOnce(button, fresh, auto);
  } finally {
    pendingAnalyses.delete(caseId);
    renderList();
    const state = aiByCase.get(caseId);
    if (activeCase?.id !== caseId && state?.status === "success") window.showToast?.(L(`${caseId} analysis ready`, `${caseId} 分析完成`));
  }
}

/* Auto-analyse (practice mode only): after staying on a development case for a moment, use the saved
   result if there is one, otherwise start the normal analysis without switching the agent's tab.
   Never in official mode, staff practice or with knowledge lookup on. Skimming with J/K does not trigger it. */
let autoTimer = null;
let autoPending = null;
const autoCancelled = new Set();
const analysisControllers = new Map();
const AUTO_DELAY_MS = 3000;

/* Next to the Analyse button: a Stop button while analysing, or "starting soon · cancel" before an auto start. */
function analyseExtrasInner(caseId) {
  if (aiByCase.get(caseId)?.status === "loading" && analysisControllers.has(caseId)) {
    return `<button type="button" class="stop-analysis" data-stop-case="${esc(caseId)}" title="${L("Stop waiting for this analysis", "停止等待此分析")}">■ ${L("Stop", "停止")}</button>`;
  }
  if (autoPending === caseId) {
    return `<span class="auto-pending">${L("Auto-analysis starting…", "即将自动分析…")} <button type="button" data-cancel-auto="${esc(caseId)}">${L("Cancel", "取消")}</button></span>`;
  }
  return "";
}
function analyseExtras(caseId) {
  return `<span id="analyse-extras" class="analyse-extras">${analyseExtrasInner(caseId)}</span>`;
}
function paintAnalyseExtras() {
  const el = document.getElementById("analyse-extras");
  if (el && activeCase) el.innerHTML = analyseExtrasInner(activeCase.id);
}

function autoAnalyseOn() {
  try { return localStorage.getItem("ss-auto-analyse") !== "0"; } catch (_) { return true; }
}
/* Opened from the Feature tour link (/?tour=1), which promises no AI calls: saved results still load for free,
   but a new analysis never starts by itself (5 Oct 2026). Clicking Analyse still works. */
const tourVisit = new URLSearchParams(location.search).get("tour") === "1";
function scheduleAutoAnalyse(caseId) {
  clearTimeout(autoTimer);
  autoPending = null;
  if (multiAgentMode || staffPractice || !developmentCases.has(caseId) || !autoAnalyseOn() || !practiceRun() || ragOn()) return;
  if (aiByCase.has(caseId) || pendingAnalyses.has(caseId) || autoCancelled.has(caseId)) return;
  if (!tourVisit) autoPending = caseId;
  autoTimer = setTimeout(async () => {
    autoPending = null;
    paintAnalyseExtras();
    if (activeCase?.id !== caseId || aiByCase.has(caseId)) return;
    const saved = await savedAnalysis(caseId);
    if (activeCase?.id !== caseId || aiByCase.has(caseId)) return;
    if (saved) { showResult(caseId, saved, true); return; }
    if (tourVisit) return;
    const button = document.querySelector(`#case-header [data-analyse-case="${caseId}"]`);
    if (button && !button.disabled) analyseCase(button, false, true);
  }, AUTO_DELAY_MS);
}

document.addEventListener("click", (event) => {
  const cancel = event.target.closest("[data-cancel-auto]");
  if (cancel) {
    clearTimeout(autoTimer);
    autoPending = null;
    autoCancelled.add(cancel.dataset.cancelAuto);
    paintAnalyseExtras();
    window.showToast?.(L("Auto-analysis cancelled for this case · no Qwen calls made", "已取消此案例的自动分析 · 未调用 Qwen"));
    return;
  }
  const stop = event.target.closest("[data-stop-case]");
  if (stop) {
    autoCancelled.add(stop.dataset.stopCase);
    analysisControllers.get(stop.dataset.stopCase)?.abort();
  }
});

async function analyseCaseOnce(button, fresh = false, auto = false) {
  const caseId = activeCase.id;
  const toolDemo = activeCase.mcp_demo === true;
  if (aiByCase.get(caseId)?.status === "loading") return;
  if (!fresh && practiceRun() && !ragOn()) {
    const saved = await savedAnalysis(caseId);
    if (saved) {
      showResult(caseId, saved);
      return;
    }
  }
  const notice = fresh
        ? L("Run a fresh Qwen analysis? It replaces the saved result for this case. 1 billable call. Nothing is sent to a customer.", "要重新运行 Qwen 分析吗？这会替换此案例已保存的结果。1 次计费调用。不会向客户发送任何内容。")
    : L("Run Qwen on this fictional practice case? 1 billable call. Nothing is sent to a customer.", "要对这个虚构练习案例运行 Qwen 吗？1 次计费调用。不会向客户发送任何内容。");
  const official = !practiceRun();
  const message = toolDemo ? "Analyse this synthetic refund case? Up to two paid Qwen calls. Routing, MCP lookup and ticket preparation run automatically. Ticket creation still requires your approval." : workflowId === "multi-agent-v2" ? "Specialist team run (Qwen-Agent): the orchestrator picks every specialist the case needs, each specialist may call its own tools, then one combine step. Usually 4 to 10 paid Qwen calls; the count and tokens are shown afterwards. Unchanged saved results are reused unless you request a fresh run. Nothing is sent to the customer. Continue?" : multiAgentMode ? "Experimental multi-agent run: up to two paid Qwen calls (router + selected specialist). Unchanged saved results are reused unless you request a fresh run. Nothing is sent to the customer. Continue?" : official
        ? L("OFFICIAL run: calls Qwen fresh (1 billable call) and saves its log in evaluation/runs. Only use this for an agreed official evaluation run. Continue?", "正式运行：会重新调用 Qwen（1 次计费调用），并将日志保存到 evaluation/runs。仅用于团队已商定的正式评估运行。要继续吗？")
    : notice;
  /* Staff view: the question in plain words. Reviewer details keep the full run description above. */
  const plain = fresh
    ? L("Analyse this chat again? The new result replaces the current one. Nothing is sent to the customer.", "重新分析这个会话吗？新结果会替换当前结果。不会向顾客发送任何内容。")
    : L("Analyse this chat with the AI team? It takes about a minute. Nothing is sent to the customer.", "让 AI 团队分析这个会话吗？大约需要一分钟。不会向顾客发送任何内容。");
  if ((multiAgentMode || fresh || staffPractice || official) && !window.confirm((typeof DEV_VIEW !== 'undefined' && DEV_VIEW) || official ? message : plain)) return;

  aiByCase.set(caseId, {
    status: "loading",
    startedAt: Date.now(),
  });

  if (!auto) activeTab = "ai";
  renderList();

  button.disabled = true;
  button.textContent = L("Analysing…", "正在分析…");

  renderContext();
  const controller = new AbortController();
  analysisControllers.set(caseId, controller);
  paintAnalyseExtras();

  try {
    const response = await fetch(toolDemo ? "/api/mcp-demo/workstation" : staffPractice ? "/api/staff-practice" : "/api/analyse-case", {
      method: "POST",
      signal: controller.signal,

      headers: {
        "Content-Type": "application/json",
      },

      body: JSON.stringify({
        case_id: caseId,
        ...(toolDemo ? {confirm_paid: true} : {}),
        ...(multiAgentMode && !staffPractice ? {workflow: workflowId} : {}),
        reuse: fresh ? "fresh" : "prefer",
        ...(staffPractice ? {} : { log: official ? "official" : "practice", rag_enabled: ragOn() }),
      }),
    });

    let result = null;

    try {
      result = await response.json();
    } catch (_) {}

    if (!response.ok) {
      const error = new Error(
        result?.error ||
          result?.message ||
          (result === null
                        ? L(`This page is not connected to the ClearReply backend (HTTP ${response.status}). Start it with: python scripts/backend.py --port 8768 (VS Code Live Server cannot run analyses).`, `此页面未连接到清答后端（HTTP ${response.status}）。请运行 python scripts/backend.py --port 8768 启动（VS Code Live Server 无法运行分析）。`)
            : L(`Backend returned HTTP ${response.status}`, `后端返回 HTTP ${response.status}`)),
      );
      error.runId = result?.run_id;
      throw error;
    }

    aiByCase.set(caseId, {
      status: "success",
      data: result,
    });
  } catch (error) {
    if (error.name === "AbortError") {
      /* The browser stops waiting; a request already sent to Qwen may still finish on the server. */
      aiByCase.set(caseId, { status: "stopped" });
      savedChecks.delete(caseId);
      window.showToast?.(L("Stopped waiting for the analysis", "已停止等待分析"));
    } else {
    const offline = error instanceof TypeError;
    aiByCase.set(caseId, {
      status: "error",
      error: offline
                ? L("Cannot reach the ClearReply backend. Check that it is running (python scripts/backend.py --port 8768), then try again.", "无法连接清答后端。请确认后端正在运行（python scripts/backend.py --port 8768），然后重试。")
        : error.message,
      runId: error.runId,
    });
    }
  } finally {
    analysisControllers.delete(caseId);
  }

  if (activeCase?.id === caseId) {
    const keepTab = activeTab;
    renderCase(caseId);

    activeTab = auto ? keepTab : "ai";

    renderContext();
  }
}

document.addEventListener("click", (e) => {
  const source = e.target.closest("[data-source]");

  if (source) {
    showSource(sources[Number(source.dataset.source)]);
  }

  const choice = e.target.closest("[data-case]");

  if (choice) {
    renderCase(choice.dataset.case);
  }

  const tab = e.target.closest("[data-tab]");

  if (tab) {
    activeTab = tab.dataset.tab;

    renderContext();
  }

  const demo = e.target.closest("[data-demo]");

  if (demo) {
    $("search").value = "";

    $("scene").value = "";

    renderCase(demo.dataset.demo);
  }

  const analyse = e.target.closest("[data-analyse-case]");

  if (analyse && !analyse.disabled) {
    analyseCase(analyse, analyse.hasAttribute("data-fresh") || aiByCase.get(activeCase.id)?.status === "success");
  }
});

$("close-dialog").addEventListener("click", () => $("source-dialog").close());

$("search").addEventListener("input", renderList);

$("scene").addEventListener("change", renderList);

/* The "development cases only" and "risk alerts only" checkboxes were replaced by the inbox tabs on 4 Oct 2026 and
   are hidden. Their saved ticks are cleared and no longer read, so a hidden filter cannot narrow the list (5 Oct 2026). */
try { localStorage.removeItem("ss-dev-only"); localStorage.removeItem("ss-risk-only"); } catch (_) {}

/* The auto-analyse switch went with the one-call mode (20 Nov 2026): a specialist-team run costs several calls, so
   an analysis only ever starts when staff click Analyse. */

fetch(staffPractice ? "/api/staff-practice" : "data.json")
  .then((r) => {
    if (!r.ok) {
      throw Error("Data export unavailable");
    }

    return r.json();
  })

  .then(async (data) => {
    if (multiAgentMode && !staffPractice) {
      const demoResponse = await fetch('/api/mcp-demo/case');
      if (demoResponse.ok) data.cases.unshift(await demoResponse.json());
    }
    if (workflowId === "multi-agent-v2" && !staffPractice) {
      // Sample conversations for the growing-team demo (demo/growth_cases.json): not hackathon data, labelled as samples.
      const samples = await fetch('/api/team-growth/cases').then((r) => (r.ok ? r.json() : null)).catch(() => null);
      ((samples && samples.cases) || []).reverse().forEach((c) => { data.cases.unshift(c); developmentCases.add(c.id); });
    }
    dataset = data;
    if (staffPractice) {
            paintPracticeHeader();
      const evalLink = document.getElementById('practice-eval-link');
      if (evalLink) evalLink.hidden = true;
      const runMode = document.getElementById('run-mode');
      if (runMode) runMode.hidden = true;
      const ragMode = document.getElementById('rag-mode');
      if (ragMode) ragMode.hidden = true;
      const runSettings = document.getElementById('run-settings');
      if (runSettings) runSettings.hidden = true;
      const devFilter = document.getElementById('dev-filter-label');
      if (devFilter) devFilter.hidden = true;
    }

    $("scene").innerHTML += [...new Set(data.cases.map((c) => c.scene))]
      .sort()
      .map(
                (s) => `<option value="${esc(s)}">${esc(label(s))}</option>`,
      )
      .join("");

    $("demos").innerHTML = data.report.demos
      .map(
        (d) => `
              <button
                                data-demo="${d.id}"
              >
                ${esc(tx(d.label))}
              </button>
            `,
      )
      .join("");

        paintDatasetStatus();

    const requested = new URLSearchParams(location.search).get("case");
    renderCase(data.cases.some((c) => c.id === requested) ? requested : (data.report.demos[0]?.id || data.cases[0].id));
  })

  .catch((err) => {
    $("messages").innerHTML = `
        <p class="fatal">
                    ${L("Could not load the dataset. Run the import script and reopen this page through the local server.", "无法加载数据集。请运行导入脚本，并通过本地服务器重新打开此页面。")}
          ${esc(err.message)}
        </p>
      `;
  });

function paintRunMode() {
  const box = { checked: true };      // the website only makes practice runs; the official-run switch is gone
  const rag = document.getElementById("rag-run")?.checked === true;
  const settings = document.getElementById("run-settings");
  if (settings) {
    settings.classList.toggle("official", !box.checked);
    // Evaluation settings stay out of the agent's way: a plain ⚙ in practice, a red warning only for official runs.
    document.getElementById("run-summary").textContent = (box.checked ? L("Settings", "设置") : L("⚠ OFFICIAL run", "⚠ 正式运行"))
      + (rag ? L(" · Knowledge", " · 知识检索") : "");
    document.getElementById("run-summary").title = [
      box.checked ? L("Practice run (not official)", "练习运行（非正式）") : L("OFFICIAL run", "正式运行"),
      rag ? L("Knowledge lookup on", "知识检索已开启") : L("Knowledge lookup off", "知识检索未开启"),
    ].join(" · ");
  }
}

/* Run settings drop-down: close it when clicking elsewhere. */
document.addEventListener("click", (event) => {
  const settings = document.getElementById("run-settings");
  if (settings?.open && !settings.contains(event.target)) settings.open = false;
});

function paintPracticeHeader() {
  if (!staffPractice) return;
  document.querySelector(".history-note").textContent = L("Independent practice · fictional evidence · live Qwen analysis is billable", "独立练习 · 虚构证据 · 实时 Qwen 分析会产生费用");
  document.querySelector(".env-text").textContent = L("STAFF PRACTICE — not official evaluation", "员工练习——非正式评估");
}

function paintDatasetStatus() {
  if (!dataset) return;
  const r = dataset.report;
  // The missing-image count is a data-import detail, shown in the developer view only (5 Oct 2026).
  $("dataset-status").textContent = DEV_VIEW ? L(
    `${r.sessions} conversations · ${r.messages} messages · ${r.missingAttachments} missing image files`,
    `${r.sessions} 个会话 · ${r.messages} 条消息 · ${r.missingAttachments} 个缺失的图片文件`,
  ) : L(`${r.sessions} conversations · ${r.messages} messages`, `${r.sessions} 个会话 · ${r.messages} 条消息`);
}

document.getElementById("rag-run")?.addEventListener("change", (e) => {
  document.getElementById("rag-mode").classList.toggle("on", e.target.checked);
  paintRunMode();
});
paintRunMode();

/* Switching language re-renders the interface in place; records, AI results and drafts are kept. */
onLangChange(() => {
  paintRunMode();
  paintPracticeHeader();
  paintDatasetStatus();
  if (!dataset) return;
  document.querySelectorAll("#scene option").forEach((o) => { if (o.value) o.textContent = label(o.value); });
  document.querySelectorAll("[data-demo]").forEach((b) => {
    const demo = dataset.report.demos.find((d) => d.id === b.dataset.demo);
    if (demo) b.textContent = tx(demo.label);
  });
  if (activeCase) renderCase(activeCase.id);
});
