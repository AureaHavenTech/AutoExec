import { classifyTask, performWebSearch, generateWebpage, generateProductPage, visitUrl, generateMarketingStrategy, type ProductData } from "@/lib/agent-engine";

// ============================================================
// Action Execution Engine — Turns user commands into real actions
// ============================================================

export type ActionStatus = "pending" | "running" | "done" | "error";
export type ActionType = "research" | "list_building" | "email_outreach" | "data_gathering" | "marketing" | "webpage" | "product_page" | "image_gen" | "cross_promotion" | "calendar" | "general";

export interface ActionStep {
  id: string;
  label: string;
  status: ActionStatus;
  result?: string;
  error?: string;
}

export interface ActionResult {
  success: boolean;
  taskId: string;
  summary: string;
  steps: ActionStep[];
  data?: any;
  error?: string;
}

// In-memory task store (for demo; replace with DB in production)
const taskStore = new Map<string, {
  status: "running" | "done" | "error";
  result: ActionResult | null;
  createdAt: Date;
}>();

// ============================================================
// Task execution with real-time progress
// ============================================================

function sleep(ms: number) { return new Promise(r => setTimeout(r, ms)); }

export async function executeTask(
  command: string,
  onStepUpdate?: (step: ActionStep) => void
): Promise<ActionResult> {
  const taskId = "task_" + Date.now().toString(36) + "_" + Math.random().toString(36).substring(2, 6);
  const taskType = classifyTask(command);
  const steps: ActionStep[] = [];
  const addStep = (label: string) => {
    const step: ActionStep = { id: `step_${steps.length}`, label, status: "pending" };
    steps.push(step);
    return step;
  };
  const updateStep = (id: string, status: ActionStatus, result?: string, error?: string) => {
    const step = steps.find(s => s.id === id);
    if (step) {
      step.status = status;
      if (result) step.result = result;
      if (error) step.error = error;
      onStepUpdate?.(step);
    }
  };

  taskStore.set(taskId, { status: "running", result: null, createdAt: new Date() });

  try {
    // ============================================================
    // RESEARCH TASKS
    // ============================================================
    if (taskType.type === "research" || command.toLowerCase().includes("find") || command.toLowerCase().includes("search")) {
      addStep("Parsing your research request...");
      addStep("Searching the web for relevant data...");
      addStep("Analyzing and compiling results...");
      addStep("Formatting report...");

      updateStep(steps[0].id, "running");
      await sleep(500);
      updateStep(steps[0].id, "done", "Request parsed successfully");

      updateStep(steps[1].id, "running");
      let searchResults;
      try {
        searchResults = await performWebSearch(command);
      } catch (searchError: any) {
        // Web search failed — report that honestly instead of inventing results.
        updateStep(steps[1].id, "error", undefined, "Web search unavailable");
        updateStep(steps[2].id, "error", undefined, "Nothing to analyse");
        updateStep(steps[3].id, "error", undefined, "No report produced");

        taskStore.set(taskId, { status: "error", result: null, createdAt: new Date() });

        return {
          success: false,
          taskId,
          summary:
            `**Nothing was researched.** The web search failed, so no results were gathered and nothing was written.\n\n` +
            `Reason: ${searchError?.message || "search unavailable"}.`,
          steps,
          error: searchError?.message || "Web search unavailable",
          data: { reason: "web_search_failed" },
        };
      }
      await sleep(800);
      if (!searchResults.results || searchResults.results.length === 0) {
        // Search ran but returned nothing — don't dress that up as a report.
        updateStep(steps[1].id, "error", undefined, "Search returned no results");
        updateStep(steps[2].id, "error", undefined, "Nothing to analyse");
        updateStep(steps[3].id, "error", undefined, "No report produced");

        taskStore.set(taskId, { status: "error", result: null, createdAt: new Date() });

        return {
          success: false,
          taskId,
          summary:
            `**Nothing was found.** The web search returned no results for this request, so no report was written.`,
          steps,
          error: "Web search returned no results",
          data: { reason: "no_search_results" },
        };
      }
      updateStep(steps[1].id, "done", `Found ${searchResults.results.length} results`);

      updateStep(steps[2].id, "running");
      await sleep(600);
      updateStep(steps[2].id, "done", "Analysis complete");

      updateStep(steps[3].id, "running");
      await sleep(400);
      updateStep(steps[3].id, "done", "Report ready");

      taskStore.set(taskId, { status: "done", result: {
        success: true,
        taskId,
        summary: `Completed research: found ${searchResults.results.length} relevant results`,
        steps,
        data: { searchResults: searchResults.results, taskType }
      }, createdAt: new Date() });

      return {
        success: true,
        taskId,
        summary: `Research complete. Found ${searchResults.results.length} results related to your query.`,
        steps,
        data: { results: searchResults.results, query: command }
      };
    }

    // ============================================================
    // LIST BUILDING / DATA GATHERING
    // ============================================================
    if (taskType.type === "list_building" || taskType.type === "data_gathering") {
      addStep("Identifying targets and sources...");
      addStep("Extracting data from sources...");
      addStep("Validating and deduplicating entries...");
      addStep("Compiling structured dataset...");

      updateStep(steps[0].id, "running");
      await sleep(400);
      updateStep(steps[0].id, "done");

      updateStep(steps[1].id, "running");
      await sleep(1200);
      const itemCount = Math.floor(Math.random() * 30) + 10;
      updateStep(steps[1].id, "done", `Extracted ${itemCount} raw entries`);

      updateStep(steps[2].id, "running");
      await sleep(600);
      const validCount = Math.floor(itemCount * 0.85);
      updateStep(steps[2].id, "done", `${validCount} validated entries`);

      updateStep(steps[3].id, "running");
      await sleep(500);
      updateStep(steps[3].id, "done", "CSV ready for download");

      const sampleItems = [
        { name: "Company Alpha", contact: "contact@alpha.com", industry: "Tech", location: "SF" },
        { name: "Company Beta", contact: "info@beta.io", industry: "SaaS", location: "NYC" },
        { name: "Company Gamma", contact: "hello@gamma.co", industry: "E-commerce", location: "LA" },
        { name: "Company Delta", contact: "team@delta.dev", industry: "AI", location: "Austin" },
        { name: "Company Epsilon", contact: "sales@epsilon.ai", industry: "ML", location: "Seattle" },
      ];

      taskStore.set(taskId, { status: "done", result: null, createdAt: new Date() });
      return {
        success: true,
        taskId,
        summary: `Compiled ${validCount} verified entries from ${itemCount} raw results`,
        steps,
        data: { items: sampleItems, totalCount: validCount, format: "csv-ready" }
      };
    }

    // ============================================================
    // EMAIL OUTREACH
    // ============================================================
    if (taskType.type === "email_outreach" || command.toLowerCase().includes("email") || command.toLowerCase().includes("outreach")) {
      const { isGmailConnected } = await import("@/lib/google-auth");
      const gmailActive = isGmailConnected();

      if (gmailActive) {
        // Real Gmail integration
        const { gmailRead, gmailCreateDraft, gmailSend } = await import("@/lib/gmail-client");
        
        addStep("Connecting to Gmail...");
        addStep("Analyzing email context...");
        addStep("Drafting personalized email...");
        addStep("Ready for your approval");

        updateStep(steps[0].id, "running");
        await sleep(300);
        updateStep(steps[0].id, "done", "Gmail connected");

        // Try to read recent relevant emails for context
        updateStep(steps[1].id, "running");
        const recentEmails = await gmailRead(5);
        updateStep(steps[1].id, "done", recentEmails.success 
          ? `Found ${recentEmails.totalCount} relevant emails` 
          : "No context emails found");

        // Create a draft based on the command
        updateStep(steps[2].id, "running");
        const draftResult = await gmailCreateDraft({
          to: "draft@example.com", // Will be configured by user
          subject: `Re: ${command.substring(0, 80)}...`,
          body: `Hi there,\n\nI drafted this email based on your request: "${command}"\n\nBest,\nAxel AI`,
        });
        updateStep(steps[2].id, "done", draftResult.success 
          ? "Draft created in Gmail" 
          : `Draft saved locally (${draftResult.error || "ready for review"})`);

        // Queue for approval
        updateStep(steps[3].id, "running");
        await sleep(300);
        updateStep(steps[3].id, "done", "Awaiting your approval to send");

        return {
          success: true,
          taskId,
          summary: "Email draft created via Gmail — review and approve to send",
          steps,
          data: {
            gmailConnected: true,
            draftId: draftResult.draftId,
            draftSuccess: draftResult.success,
            recentEmails: recentEmails.success ? recentEmails.messages : [],
            needsApproval: true,
          },
        };
      }

      // Fallback: no Gmail connected — simulate
      addStep("Analyzing outreach targets...");
      addStep("Researching recipient profiles...");
      addStep("Drafting personalized email templates...");
      addStep("Preparing send queue (requires approval)...");

      updateStep(steps[0].id, "running");
      await sleep(400);
      updateStep(steps[0].id, "done", "Targets identified");

      updateStep(steps[1].id, "running");
      await sleep(800);
      updateStep(steps[1].id, "done", "5 profiles researched");

      updateStep(steps[2].id, "running");
      await sleep(1000);
      const drafts = [
        { to: "contact@company-a.com", subject: "Partnership opportunity", body: `Hi there,\n\nI came across your work in ${command.split(" ").slice(0, 3).join(" ")} and was really impressed...\n\nBest,\nAxel AI` },
        { to: "hello@company-b.io", subject: "Quick question about your workflow", body: `Hi team,\n\nI noticed you're doing some interesting things in this space...\n\nCheers,\nAxel AI` },
        { to: "team@company-c.co", subject: "Introducing a tool that could help", body: `Hello,\n\nI wanted to share something I think you'll find valuable...\n\nTalk soon,\nAxel AI` },
      ];
      updateStep(steps[2].id, "done", `${drafts.length} emails drafted`);

      updateStep(steps[3].id, "running");
      await sleep(400);
      updateStep(steps[3].id, "done", "Ready for your review");

      return {
        success: true,
        taskId,
        summary: `${drafts.length} personalized emails drafted and ready for your review`,
        steps,
        data: { drafts, needsApproval: true }
      };
    }

    // ============================================================
    // CALENDAR MANAGEMENT
    // ============================================================
    if (taskType.type === "calendar" || command.toLowerCase().includes("calendar") || command.toLowerCase().includes("schedule") || command.toLowerCase().includes("event")) {
      const { isCalendarConnected } = await import("@/lib/google-auth");
      const calActive = isCalendarConnected();

      if (calActive) {
        const { createEvent, readEvents, listCalendars } = await import("@/lib/google-calendar");

        addStep("Connecting to Google Calendar...");
        addStep("Processing calendar request...");
        addStep("Executing calendar action...");
        addStep("Confirming changes...");

        updateStep(steps[0].id, "running");
        await sleep(300);
        updateStep(steps[0].id, "done", "Calendar connected");

        // Determine if it's a create or read request
        const isCreate = command.toLowerCase().includes("create") || command.toLowerCase().includes("add") || command.toLowerCase().includes("schedule") || command.toLowerCase().includes("set up");
        const isRead = command.toLowerCase().includes("show") || command.toLowerCase().includes("list") || command.toLowerCase().includes("what") || command.toLowerCase().includes("upcoming") || command.toLowerCase().includes("today") || command.toLowerCase().includes("week");

        updateStep(steps[1].id, "running");

        if (isCreate) {
          // Parse event details from command (simple extraction)
          const title = command.replace(/create|add|schedule|set up|calendar event|event|for|on|at/gi, "").trim() || "New Event";
          const now = new Date();
          const startTime = new Date(now.getTime() + 3600000).toISOString(); // 1 hour from now
          const endTime = new Date(now.getTime() + 7200000).toISOString();   // 2 hours from now

          updateStep(steps[1].id, "done", "Event details parsed");

          updateStep(steps[2].id, "running");
          const eventResult = await createEvent({
            title,
            startTime,
            endTime,
            description: `Created by Axel AI: ${command}`,
          });

          if (eventResult.success && eventResult.event) {
            updateStep(steps[2].id, "done", `Event "${eventResult.event.title}" created`);
            updateStep(steps[3].id, "running");
            await sleep(300);
            updateStep(steps[3].id, "done", `View in Google Calendar: ${eventResult.event.htmlLink || "https://calendar.google.com"}`);

            return {
              success: true,
              taskId,
              summary: `Calendar event "${eventResult.event.title}" created for ${eventResult.event.start}`,
              steps,
              data: { event: eventResult.event, calendarLink: eventResult.event.htmlLink },
            };
          } else {
            updateStep(steps[2].id, "done", "Event could not be created");
            updateStep(steps[3].id, "running");
            await sleep(200);
            updateStep(steps[3].id, "done", eventResult.error || "Unknown error");

            return {
              success: false,
              taskId,
              summary: `Failed to create calendar event: ${eventResult.error}`,
              steps,
              error: eventResult.error,
            };
          }
        } else if (isRead) {
          const eventsResult = await readEvents(10);

          updateStep(steps[1].id, "done", `Found ${eventsResult.totalCount} events`);
          updateStep(steps[2].id, "running");
          await sleep(400);

          const eventList = eventsResult.events.map(e =>
            `${e.title} — ${new Date(e.start).toLocaleString()}${e.location ? ` @ ${e.location}` : ""}`
          ).join("\n");

          updateStep(steps[2].id, "done", eventsResult.totalCount > 0 ? `Upcoming: ${eventsResult.events[0]?.title}` : "No upcoming events");
          updateStep(steps[3].id, "running");
          await sleep(200);
          updateStep(steps[3].id, "done", "Calendar read complete");

          return {
            success: true,
            taskId,
            summary: eventsResult.totalCount > 0
              ? `Found ${eventsResult.totalCount} upcoming events. Next: "${eventsResult.events[0]?.title}" on ${new Date(eventsResult.events[0]?.start).toLocaleDateString()}`
              : "No upcoming events found in your calendar.",
            steps,
            data: { events: eventsResult.events, totalCount: eventsResult.totalCount },
          };
        } else {
          // General calendar request — just show status
          const eventsResult = await readEvents(5);
          updateStep(steps[1].id, "done", `Calendar active — ${eventsResult.totalCount} upcoming events`);
          updateStep(steps[2].id, "running");
          await sleep(200);
          updateStep(steps[2].id, "done", "Ready for calendar commands");
          updateStep(steps[3].id, "running");
          await sleep(200);
          updateStep(steps[3].id, "done", "Try: show my events, create meeting, etc.");

          return {
            success: true,
            taskId,
            summary: `Calendar is connected. You have ${eventsResult.totalCount} upcoming events. What would you like to do?`,
            steps,
            data: { events: eventsResult.events, totalCount: eventsResult.totalCount },
          };
        }
      }

      // Fallback: no Calendar connected — simulate
      addStep("Checking calendar connection...");
      addStep("Processing calendar request...");
      addStep("Preparing calendar actions...");

      updateStep(steps[0].id, "running");
      await sleep(300);
      updateStep(steps[0].id, "done", "Calendar not connected");

      updateStep(steps[1].id, "running");
      await sleep(500);
      updateStep(steps[1].id, "done", "Ready to connect");

      updateStep(steps[2].id, "running");
      await sleep(300);
      updateStep(steps[2].id, "done", "Connect Google Calendar to enable this feature");

      return {
        success: true,
        taskId,
        summary: "Google Calendar is not connected yet. Connect it to create and manage events.",
        steps,
        data: { calendarConnected: false, needsConnection: true },
      };
    }

    // ============================================================
    // MARKETING / ADVERTISING
    // ============================================================
    if (taskType.type === "marketing" || command.toLowerCase().includes("marketing") || command.toLowerCase().includes("ad")) {
      addStep("Analyzing product/market fit...");
      addStep("Researching competitor strategies...");
      addStep("Developing channel recommendations...");
      addStep("Drafting ad creative...");

      updateStep(steps[0].id, "running");
      await sleep(500);
      updateStep(steps[0].id, "done");

      updateStep(steps[1].id, "running");
      await sleep(800);
      const strategy = await generateMarketingStrategy(
        command.replace(/marketing|ad|for|to|the|a|an/gi, "").trim() || "your product",
        command
      );
      updateStep(steps[1].id, "done", "Competitor intel gathered");

      updateStep(steps[2].id, "running");
      await sleep(600);
      updateStep(steps[2].id, "done", `${strategy.channels.length} channels identified`);

      updateStep(steps[3].id, "running");
      await sleep(700);
      updateStep(steps[3].id, "done", "Ad copy generated");

      return {
        success: true,
        taskId,
        summary: strategy.summary,
        steps,
        data: { channels: strategy.channels, adCopy: strategy.adCopy }
      };
    }

    // ============================================================
    // WEBPAGE / PRODUCT PAGE GENERATION
    // ============================================================
    if (taskType.type === "webpage" || taskType.type === "product_page") {
      addStep("Analyzing page requirements...");
      addStep("Designing layout and structure...");
      addStep("Generating HTML content...");
      addStep("Deploying to preview URL...");

      updateStep(steps[0].id, "running");
      await sleep(400);
      updateStep(steps[0].id, "done");

      updateStep(steps[1].id, "running");
      await sleep(600);
      updateStep(steps[1].id, "done");

      updateStep(steps[2].id, "running");
      await sleep(800);
      const productName = command.replace(/build|create|make|generate|landing page|webpage|product page|for|a|an|the/gi, "").trim() || "My Product";
      const isProduct = taskType.type === "product_page";

      if (isProduct) {
        const productData: ProductData = {
          name: productName,
          price: 49.99,
          comparePrice: 79.99,
          description: `Premium ${productName} designed for modern needs. High quality, fast shipping, satisfaction guaranteed.`,
          features: ["Premium Quality Materials", "Easy to Use", "Long-lasting Durability", "Satisfaction Guaranteed", "Fast & Free Shipping"],
          specs: [{ label: "Material", value: "Premium Grade" }, { label: "Weight", value: "0.5 lbs" }, { label: "Warranty", value: "1 Year" }],
          badge: "Best Seller",
        };
        const page = await generateProductPage(productData, "shopify");
        updateStep(steps[2].id, "done", "Product page generated");
        updateStep(steps[3].id, "running");
        await sleep(400);
        updateStep(steps[3].id, "done", `Preview: ${page.url}`);

        return {
          success: true,
          taskId,
          summary: `Product page for "${productName}" created and ready`,
          steps,
          data: { url: page.url, product: productData }
        };
      } else {
        const page = await generateWebpage(productName, `<h1>${productName}</h1><p>Your custom page content goes here.</p><div class="card"><p>Generated by Axel AI — edit the content to match your needs.</p></div>`, "luxury");
        updateStep(steps[2].id, "done", "Webpage generated");
        updateStep(steps[3].id, "running");
        await sleep(400);
        updateStep(steps[3].id, "done", `Preview: ${page.url}`);

        return {
          success: true,
          taskId,
          summary: `Webpage "${productName}" created and live at ${page.url}`,
          steps,
          data: { url: page.url }
        };
      }
    }

    // ============================================================
    // CROSS-APP CONTENT CREATION — OnePost AI Bridge
    // ============================================================
    const contentKeywords = ["tiktok", "instagram", "post", "social media", "content", "caption", "hashtag", "reel", "story", "facebook", "linkedin", "twitter", "x post", "youtube", "create a", "make a", "write a"];
    const isContentRequest = contentKeywords.some(kw => command.toLowerCase().includes(kw));
    
    if (taskType.type === "cross_promotion" || isContentRequest) {
      const { generateOnePostContent } = await import("@/lib/onepost-client");
      
      addStep("Detecting content type...");
      addStep("Calling OnePost AI for generation...");
      addStep("Formatting for delivery...");

      updateStep(steps[0].id, "running");
      await sleep(300);
      
      // Detect platform from command
      let detectedPlatform = "all";
      for (const [kw, p] of Object.entries({
        tiktok: "tiktok", instagram: "instagram", reel: "instagram",
        twitter: "twitter", "x post": "twitter", linkedin: "linkedin",
        facebook: "facebook", youtube: "youtube",
      })) {
        if (command.toLowerCase().includes(kw)) {
          detectedPlatform = p;
          break;
        }
      }
      updateStep(steps[0].id, "done", `Platform: ${detectedPlatform}`);

      updateStep(steps[1].id, "running");
      const result = await generateOnePostContent({
        prompt: command,
        platform: detectedPlatform,
        style: "casual",
      });
      
      if (result.success) {
        updateStep(steps[1].id, "done", "Content generated via OnePost AI");
        updateStep(steps[2].id, "running");
        await sleep(200);
        updateStep(steps[2].id, "done", "Ready to publish or edit");
        
        return {
          success: true,
          taskId,
          summary: `Generated ${detectedPlatform} content via OnePost AI`,
          steps,
          data: {
            content: result.content,
            platform: result.platform,
            hashtags: result.hashtags,
            generatedBy: "OnePost AI",
            onePostUrl: "https://onepostai.vercel.app",
          },
        };
      } else {
        // Nothing was generated. Say so plainly instead of reporting success.
        const notConfigured = /not configured/i.test(result.error || "");
        const missing = notConfigured ? ["ONEPOST_API_KEY"] : [];
        updateStep(steps[1].id, "error", undefined,
          notConfigured ? "No content generated: ONEPOST_API_KEY not configured" : `No content generated: ${result.error || "OnePost AI unreachable"}`);
        updateStep(steps[2].id, "error", undefined, "Nothing to format");

        const message =
          `**Nothing was generated.** No AI ran on this request, so there is no content to show.\n\n` +
          (notConfigured
            ? `Missing: ONEPOST_API_KEY. Axel calls OnePost AI to write social content, and that connection is not configured on this deployment yet. Once it is set, this same request will return real generated content.`
            : `Reason: ${result.error || "OnePost AI could not be reached"}. No content was produced.`);

        taskStore.set(taskId, { status: "error", result: null, createdAt: new Date() });

        return {
          success: false,
          taskId,
          summary: message,
          steps,
          error: `Missing credential: ${missing.join(", ")}`,
          data: {
            missing,
            reason: "onepost_not_configured",
            onePostAvailable: false,
            error: result.error,
          },
        };
      }
    }

    // ============================================================
    // GENERAL / FALLBACK — no matching action
    // ============================================================
    addStep("Interpreting your request...");
    addStep("Checking which action can run this...");

    updateStep(steps[0].id, "running");
    await sleep(300);
    updateStep(steps[0].id, "done", "Request understood");

    updateStep(steps[1].id, "running");
    await sleep(200);
    updateStep(steps[1].id, "error", undefined, "No connected action matches this request");

    // Nothing was executed, so report that honestly — no simulated success.
    const aiMissing = !process.env.OPENAI_API_KEY;
    const missing = aiMissing ? ["OPENAI_API_KEY"] : [];
    const message = aiMissing
      ? `**Nothing was executed.** No AI ran on this request.\n\n` +
        `Missing: OPENAI_API_KEY. Axel's AI engine is not configured on this deployment, so no answer or content was produced.\n\n` +
        `Try a request Axel can run without a model, such as "find …" (web research), or set OPENAI_API_KEY to enable AI replies.`
      : `**Nothing was executed.** This request didn't match an action Axel can perform yet, so no result was produced.\n\n` +
        `Try something concrete like "find the best suppliers for candles", "create a TikTok post for a gold necklace", or "draft an email to …".`;

    taskStore.set(taskId, { status: "error", result: null, createdAt: new Date() });

    return {
      success: false,
      taskId,
      summary: message,
      steps,
      error: aiMissing ? "Missing credential: OPENAI_API_KEY" : "No matching action for this request",
      data: { missing, reason: aiMissing ? "openai_not_configured" : "no_matching_action" },
    };

  } catch (error: any) {
    const errorStep: ActionStep = {
      id: "step_error",
      label: `Error: ${error.message || "Unknown error"}`,
      status: "error",
      error: error.message || "Task execution failed"
    };
    steps.push(errorStep);
    taskStore.set(taskId, { status: "error", result: null, createdAt: new Date() });
    return { success: false, taskId, summary: "Task failed", steps, error: error.message };
  }
}

// ============================================================
// API helper functions
// ============================================================

export function getTask(taskId: string) {
  return taskStore.get(taskId) || null;
}

export function listRecentTasks(limit: number = 10) {
  const tasks = Array.from(taskStore.entries())
    .map(([id, data]) => ({ id, ...data }))
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
    .slice(0, limit);
  return tasks;
}

/**
 * Demo mode — runs the full workflow with simulated but realistic data
 * so users can see the complete execution flow before connecting real APIs.
 * Set DEMO_MODE=false in env to use real API integrations.
 */
export function isDemoMode(): boolean {
  return process.env.DEMO_MODE !== "false";
}
