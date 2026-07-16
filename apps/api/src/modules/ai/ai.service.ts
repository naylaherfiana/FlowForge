import { Injectable, BadRequestException, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { validateWorkflow } from '../../engine/parser';
import type { WorkflowDefinition } from '../../engine/types';

/**
 * System prompt for the LLM.
 * Pins the exact JSON schema, provides few-shot examples,
 * and forbids any non-JSON output.
 */
const SYSTEM_PROMPT = `You are a workflow DAG generator for FlowForge.
You MUST respond with ONLY a valid JSON object matching the WorkflowDefinition schema below.
Do NOT include any text, explanation, or markdown — ONLY the raw JSON object.

## WorkflowDefinition JSON Schema

{
  "name": "string (workflow name)",
  "description": "string (optional)",
  "steps": [
    {
      "id": "string (unique step identifier, use snake_case like 'fetch_data')",
      "name": "string (human-readable name)",
      "type": "http" | "script" | "delay" | "conditional",
      "config": {
        // For http: { "url": "string", "method": "GET|POST|PUT|DELETE", "headers": {}, "body": {} }
        // For script: { "script": "string (shell command or code)" }
        // For delay: { "durationMs": number }
        // For conditional: { "expression": "string", "onTrue": "step_id", "onFalse": "step_id" }
      },
      "dependsOn": ["step_id_1", "step_id_2"],
      "retryPolicy": {
        "maxRetries": 3,
        "initialDelayMs": 1000,
        "maxDelayMs": 30000,
        "backoffMultiplier": 2
      }
    }
  ],
  "globalTimeoutMs": 300000
}

## Rules

1. Every step must have a unique "id" (snake_case).
2. "dependsOn" must only reference step IDs that exist in the workflow.
3. The DAG must be acyclic — no circular dependencies.
4. Root steps (no dependencies) have "dependsOn": [].
5. Use appropriate step types based on the description.
6. Add sensible retry policies for HTTP steps.
7. Set globalTimeoutMs to 5 minutes (300000) unless the user implies otherwise.

## Few-shot Examples

User: "Fetch user data from the API, transform it, then send a notification email"
Response:
{
  "name": "fetch-transform-notify",
  "description": "Fetch user data, transform, and notify",
  "steps": [
    { "id": "fetch_users", "name": "Fetch Users", "type": "http", "config": { "url": "https://api.example.com/users", "method": "GET" }, "dependsOn": [], "retryPolicy": { "maxRetries": 3, "initialDelayMs": 1000, "maxDelayMs": 10000, "backoffMultiplier": 2 } },
    { "id": "transform_data", "name": "Transform Data", "type": "script", "config": { "script": "transform-users.sh" }, "dependsOn": ["fetch_users"] },
    { "id": "send_notification", "name": "Send Email", "type": "http", "config": { "url": "https://api.sendgrid.com/v3/mail/send", "method": "POST" }, "dependsOn": ["transform_data"], "retryPolicy": { "maxRetries": 2, "initialDelayMs": 2000, "maxDelayMs": 10000, "backoffMultiplier": 2 } }
  ],
  "globalTimeoutMs": 300000
}

User: "Check if inventory is low, if so order more, then update dashboard"
Response:
{
  "name": "inventory-check-reorder",
  "description": "Check inventory levels and reorder if needed",
  "steps": [
    { "id": "check_inventory", "name": "Check Inventory", "type": "http", "config": { "url": "https://api.warehouse.com/inventory", "method": "GET" }, "dependsOn": [], "retryPolicy": { "maxRetries": 3, "initialDelayMs": 1000, "maxDelayMs": 10000, "backoffMultiplier": 2 } },
    { "id": "evaluate_levels", "name": "Evaluate Levels", "type": "conditional", "config": { "expression": "inventory.quantity < threshold", "onTrue": "place_order", "onFalse": "update_dashboard" }, "dependsOn": ["check_inventory"] },
    { "id": "place_order", "name": "Place Order", "type": "http", "config": { "url": "https://api.supplier.com/orders", "method": "POST" }, "dependsOn": ["evaluate_levels"], "retryPolicy": { "maxRetries": 2, "initialDelayMs": 2000, "maxDelayMs": 15000, "backoffMultiplier": 2 } },
    { "id": "update_dashboard", "name": "Update Dashboard", "type": "http", "config": { "url": "https://dashboard.internal/api/inventory", "method": "PUT" }, "dependsOn": ["evaluate_levels"] }
  ],
  "globalTimeoutMs": 300000
}`;

@Injectable()
export class AiService {
  private readonly logger = new Logger(AiService.name);

  constructor(private readonly configService: ConfigService) {}

  /**
   * Generates a DAG workflow definition from a natural language description.
   *
   * Strategy:
   * 1. Send the description to the LLM with a pinned system prompt
   * 2. Parse the JSON response
   * 3. Validate against the same schema used for manual workflow creation
   * 4. On validation failure, retry once with the error appended to prompt
   * 5. On second failure, return a clear error
   */
  async generateDag(
    description: string,
    maxSteps: number = 10,
  ): Promise<WorkflowDefinition> {
    const apiKey = this.configService.get<string>('OPENAI_API_KEY');
    const geminiKey = this.configService.get<string>('GEMINI_API_KEY') || (apiKey?.startsWith('AIza') ? apiKey : undefined);

    if (geminiKey) {
      return this.generateWithGemini(description, maxSteps, geminiKey);
    }

    if (apiKey) {
      return this.generateWithLlm(description, maxSteps, apiKey);
    }

    // Fall back to rule-based generation when no API key is configured
    return this.generateFallbackDag(description, maxSteps);
  }

  private async generateWithGemini(
    description: string,
    maxSteps: number,
    apiKey: string,
  ): Promise<WorkflowDefinition> {
    const truncatedDesc =
      description.length > 2000
        ? description.substring(0, 2000) + '... (truncated)'
        : description;

    const configModel = this.configService.get<string>('GEMINI_MODEL');
    const modelsToTry = configModel
      ? [configModel, 'gemini-2.0-flash', 'gemini-1.5-flash']
      : ['gemini-2.5-flash', 'gemini-2.0-flash', 'gemini-1.5-flash'];

    const userPrompt = `Generate a workflow DAG for: "${truncatedDesc}"\n\nConstraints: Maximum ${maxSteps} steps.`;

    let lastError: string | null = null;

    for (let attempt = 0; attempt < 2; attempt++) {
      const promptText = attempt === 0
        ? userPrompt
        : `${userPrompt}\n\nPrevious attempt failed validation: ${lastError}\nPlease fix the issues and try again.`;

      let content: string | null = null;

      for (const model of modelsToTry) {
        try {
          const response = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`,
            {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
              },
              body: JSON.stringify({
                contents: [
                  {
                    parts: [
                      {
                        text: promptText,
                      },
                    ],
                  },
                ],
                systemInstruction: {
                  parts: [
                    {
                      text: SYSTEM_PROMPT,
                    },
                  ],
                },
                generationConfig: {
                  responseMimeType: 'application/json',
                  temperature: 0.3,
                  maxOutputTokens: 2048,
                },
              }),
            },
          );

          if (!response.ok) {
            const error = await response.json().catch(() => ({}));
            const errStr = JSON.stringify(error);
            if (
              response.status === 404 ||
              errStr.includes('not found') ||
              errStr.includes('NOT_FOUND') ||
              errStr.includes('does not exist')
            ) {
              this.logger.warn(`Model ${model} not found or not supported. Trying next...`);
              continue;
            }
            throw new Error(
              `Gemini API error: ${response.status} — ${errStr}`,
            );
          }

          const data = (await response.json()) as any;
          content = data.candidates?.[0]?.content?.parts?.[0]?.text;
          if (content) {
            this.logger.log(`Successfully generated DAG using Gemini model: ${model}`);
            break;
          }
        } catch (err: any) {
          if (modelsToTry.indexOf(model) === modelsToTry.length - 1) {
            throw err;
          }
          this.logger.warn(`Failed with model ${model}: ${err.message}. Trying next...`);
        }
      }

      if (!content) {
        throw new Error('All configured Gemini models failed to generate content');
      }

      try {
        const jsonStr = this.extractJson(content);
        const definition: WorkflowDefinition = JSON.parse(jsonStr);

        validateWorkflow(definition);

        return definition;
      } catch (error) {
        lastError =
          error instanceof Error ? error.message : String(error);
        this.logger.warn(
          `Gemini DAG validation attempt ${attempt + 1} failed: ${lastError}`,
        );

        if (attempt === 1) {
          throw new BadRequestException(
            `Failed to generate a valid DAG after 2 attempts with Gemini. Last error: ${lastError}`,
          );
        }
      }
    }

    throw new BadRequestException('Gemini DAG generation failed unexpectedly');
  }

  private async generateWithLlm(
    description: string,
    maxSteps: number,
    apiKey: string,
  ): Promise<WorkflowDefinition> {
    // Truncate very long descriptions to stay within token limits
    const truncatedDesc =
      description.length > 2000
        ? description.substring(0, 2000) + '... (truncated)'
        : description;

    const userPrompt = `Generate a workflow DAG for: "${truncatedDesc}"\n\nConstraints: Maximum ${maxSteps} steps.`;

    let lastError: string | null = null;

    // Attempt up to 2 times (initial + 1 retry with error feedback)
    for (let attempt = 0; attempt < 2; attempt++) {
      const messages = [
        { role: 'system', content: SYSTEM_PROMPT },
        {
          role: 'user',
          content: attempt === 0
            ? userPrompt
            : `${userPrompt}\n\nPrevious attempt failed validation: ${lastError}\nPlease fix the issues and try again.`,
        },
      ];

      try {
        const response = await fetch(
          'https://api.openai.com/v1/chat/completions',
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${apiKey}`,
            },
            body: JSON.stringify({
              model: 'gpt-4o-mini',
              messages,
              max_tokens: 2048,
              temperature: 0.3, // Low temperature for more deterministic output
            }),
          },
        );

        if (!response.ok) {
          const error = await response.json().catch(() => ({}));
          throw new Error(
            `OpenAI API error: ${response.status} — ${JSON.stringify(error)}`,
          );
        }

        // Type annotation for the response shape we need
        const data = (await response.json()) as {
          choices: Array<{
            message: { content: string };
          }>;
        };
        const content = data.choices?.[0]?.message?.content;

        if (!content) {
          throw new Error('Empty response from LLM');
        }

        // Extract JSON from the response (handle markdown code blocks)
        const jsonStr = this.extractJson(content);
        const definition: WorkflowDefinition = JSON.parse(jsonStr);

        // Validate using the same parser as manual workflow creation
        validateWorkflow(definition);

        return definition;
      } catch (error) {
        lastError =
          error instanceof Error ? error.message : String(error);
        this.logger.warn(
          `AI DAG generation attempt ${attempt + 1} failed: ${lastError}`,
        );

        if (attempt === 1) {
          throw new BadRequestException(
            `Failed to generate a valid DAG after 2 attempts. Last error: ${lastError}`,
          );
        }
      }
    }

    // TypeScript exhaustiveness — should never reach here
    throw new BadRequestException('DAG generation failed unexpectedly');
  }

  /**
   * Rule-based fallback when no LLM API key is configured.
   * Parses keywords from the description to build a simple DAG.
   */
  private generateFallbackDag(
    description: string,
    maxSteps: number,
  ): WorkflowDefinition {
    const lower = description.toLowerCase();
    const steps: WorkflowDefinition['steps'] = [];
    let lastStepId: string | null = null;

    const addStep = (id: string, name: string, type: string, config: Record<string, unknown>) => {
      if (steps.length >= maxSteps) return;
      steps.push({
        id,
        name,
        type: type as 'http' | 'script' | 'delay' | 'conditional',
        config: config as any, // Cast config to any to bypass union type checking in dynamic fallback generator
        dependsOn: lastStepId ? [lastStepId] : [],
      });
      lastStepId = id;
    };

    // Simple keyword extraction
    if (lower.includes('fetch') || lower.includes('get') || lower.includes('retrieve') || lower.includes('download')) {
      addStep('fetch_data', 'Fetch Data', 'http', { url: 'https://api.example.com/data', method: 'GET' });
    }

    if (lower.includes('transform') || lower.includes('process') || lower.includes('convert') || lower.includes('parse')) {
      addStep('transform_data', 'Transform Data', 'script', { script: 'transform.sh' });
    }

    if (lower.includes('check') || lower.includes('validate') || lower.includes('verify')) {
      addStep('validate', 'Validate', 'script', { script: 'validate.sh' });
    }

    if (lower.includes('wait') || lower.includes('delay') || lower.includes('pause')) {
      addStep('wait', 'Wait', 'delay', { durationMs: 5000 });
    }

    if (lower.includes('send') || lower.includes('notify') || lower.includes('email') || lower.includes('alert')) {
      addStep('notify', 'Send Notification', 'http', { url: 'https://api.notification.com/send', method: 'POST' });
    }

    if (lower.includes('save') || lower.includes('store') || lower.includes('write') || lower.includes('update')) {
      addStep('save_results', 'Save Results', 'http', { url: 'https://api.example.com/results', method: 'POST' });
    }

    if (lower.includes('deploy') || lower.includes('publish') || lower.includes('release')) {
      addStep('deploy', 'Deploy', 'script', { script: 'deploy.sh' });
    }

    // Ensure at least one step
    if (steps.length === 0) {
      addStep('process', 'Process', 'script', { script: 'process.sh' });
    }

    // Generate a sensible name from the description
    const name = description
      .substring(0, 50)
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, '')
      .trim()
      .replace(/\s+/g, '-');

    const definition: WorkflowDefinition = {
      name: name || 'generated-workflow',
      description,
      steps,
      globalTimeoutMs: 300000,
    };

    // Validate the generated definition
    try {
      validateWorkflow(definition);
    } catch (error) {
      throw new BadRequestException(
        `Generated DAG failed validation: ${error instanceof Error ? error.message : String(error)}`,
      );
    }

    return definition;
  }

  /** Extracts JSON from a string that might contain markdown code blocks */
  private extractJson(content: string): string {
    // Try to extract from ```json ... ``` blocks
    const jsonBlockMatch = content.match(/```(?:json)?\s*\n?([\s\S]*?)\n?```/);
    if (jsonBlockMatch) {
      return jsonBlockMatch[1].trim();
    }

    // Try to find raw JSON object
    const jsonMatch = content.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      return jsonMatch[0];
    }

    return content.trim();
  }
}
