import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { RULES } from "../src/core/rules.ts";
import { getStore } from "../src/server/store.ts";
import { calculateLive, explainSchema, prequalSchema } from "../src/server/tools.ts";
import { huspyProjects, huspyRates } from "../src/server/huspy.ts";

/**
 * MCP server: the agent's calculator and rules, plus read access to the broker board, for any MCP client
 * (a consultant's assistant, an IDE, another agent). Run: npm run mcp  (stdio). The leads tools need DATABASE_URL; without it the store is empty.
 */

const server = new McpServer({ name: "brass-tacks", version: "0.1.0" });
const json = (v: unknown) => ({ content: [{ type: "text" as const, text: JSON.stringify(v, null, 1) }] });

server.registerTool("calculate_prequalification", {
  title: "UAE mortgage pre-qualification",
  description: "Exact maximum loan, down payment, monthly payment and debt burden ratio under the CBUAE mortgage rules. An indication, not an approval.",
  inputSchema: prequalSchema.shape,
}, async (a) => {
  try {
    return json(await calculateLive(prequalSchema.parse(a)));
  } catch (e) {
    return json({ error: (e as Error).message });
  }
});

server.registerTool("explain_rule", {
  title: "Explain a rule",
  description: `Plain-English explanation of one rule in the rules file (version ${RULES.version}).`,
  inputSchema: explainSchema.shape,
}, async (a) => json(RULES.rules.find((r) => r.id === a.rule_id) ?? { error: "unknown rule" }));

server.registerTool("huspy_rates", {
  title: "Huspy's published mortgage rates",
  description: "The products and rates Huspy's own mortgage calculator shows, read live from huspy.com.",
  inputSchema: {},
}, async () => json(await huspyRates()));

server.registerTool("huspy_projects", {
  title: "Huspy's published UAE projects",
  description: "Projects listed on huspy.com with area, developer, starting price and handover, read live.",
  inputSchema: { max_price: z.number().positive().optional(), emirate: z.string().optional() },
}, async (a) => json((await huspyProjects()).filter((p) => (!a.max_price || p.min_price <= a.max_price) && (!a.emirate || p.emirate.toLowerCase().includes(a.emirate.toLowerCase())))));

server.registerTool("list_leads", {
  title: "Broker board",
  description: "Leads booked by the voice agent, newest first, with verdict, maximum loan and callback time.",
  inputSchema: { status: z.enum(["new", "contacted", "preapproved", "lost"]).optional(), limit: z.number().int().min(1).max(60).default(20) },
}, async (a) => {
  const leads = (await getStore().listLeads(60)).filter((l) => !a.status || l.status === a.status).slice(0, a.limit);
  return json(leads.map((l) => ({
    id: l.id, name: l.name, status: l.status, synthetic: l.synthetic, preferred_time: l.preferred_time, summary: l.summary,
    verdict: l.calculation.result.verdict, max_loan: l.calculation.result.max_loan, property_price: l.calculation.input.property_price,
  })));
});

server.registerTool("get_lead", {
  title: "One lead",
  description: "Full case for one lead: answers, stored calculation with notes, and the call transcript.",
  inputSchema: { id: z.string().regex(/^BT-[0-9A-Z]{4}$/) },
}, async (a) => json((await getStore().getLead(a.id)) ?? { error: "unknown lead" }));

await server.connect(new StdioServerTransport());
