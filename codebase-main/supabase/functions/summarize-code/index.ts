import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
};

interface SummarizeRequest {
  filePath: string;
  language: string;
  codeContent: string;
}

interface SummarizeResponse {
  summary: string;
  componentType: string;
  tags: string[];
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, {
      status: 200,
      headers: corsHeaders,
    });
  }

  try {
    const { filePath, language, codeContent }: SummarizeRequest = await req.json();

    const summary = generateSummary(filePath, language, codeContent);
    const componentType = detectComponentType(filePath, codeContent);
    const tags = extractTags(filePath, codeContent);

    const response: SummarizeResponse = {
      summary,
      componentType,
      tags,
    };

    return new Response(JSON.stringify(response), {
      headers: {
        ...corsHeaders,
        "Content-Type": "application/json",
      },
    });
  } catch (error) {
    return new Response(
      JSON.stringify({ error: error.message || "Failed to summarize code" }),
      {
        status: 500,
        headers: {
          ...corsHeaders,
          "Content-Type": "application/json",
        },
      }
    );
  }
});

function generateSummary(filePath: string, language: string, codeContent: string): string {
  const fileName = filePath.split('/').pop() || '';
  const lowerContent = codeContent.toLowerCase();
  const lines = codeContent.split('\n');
  
  if (lowerContent.includes('login') || lowerContent.includes('signin') || lowerContent.includes('auth')) {
    return `Authentication module handling user login, sign-in flows, and credential validation.`;
  }
  
  if (lowerContent.includes('api') || lowerContent.includes('fetch') || lowerContent.includes('axios') || lowerContent.includes('http')) {
    return `API integration layer for handling HTTP requests and external service communication.`;
  }
  
  if (lowerContent.includes('database') || lowerContent.includes('query') || lowerContent.includes('sql')) {
    return `Database interaction module for querying and managing persistent data.`;
  }
  
  if (lowerContent.includes('component') || lowerContent.includes('render') || lowerContent.includes('jsx') || lowerContent.includes('tsx')) {
    return `UI component defining the visual interface and user interactions.`;
  }
  
  if (lowerContent.includes('test') || lowerContent.includes('describe') || lowerContent.includes('it(')) {
    return `Test suite covering unit and integration tests for the codebase.`;
  }
  
  if (lowerContent.includes('config') || lowerContent.includes('settings') || lowerContent.includes('env')) {
    return `Configuration file managing application settings and environment variables.`;
  }
  
  if (lowerContent.includes('util') || lowerContent.includes('helper')) {
    return `Utility functions providing reusable helper methods across the application.`;
  }
  
  if (lowerContent.includes('bluetooth') || lowerContent.includes('ble')) {
    return `Bluetooth Low Energy (BLE) implementation for device connectivity and communication.`;
  }
  
  if (lowerContent.includes('animation') || lowerContent.includes('transition')) {
    return `Animation module defining visual transitions and motion effects.`;
  }
  
  if (lowerContent.includes('router') || lowerContent.includes('route') || lowerContent.includes('navigation')) {
    return `Routing and navigation logic managing application flow and screen transitions.`;
  }
  
  return `${language} module: ${fileName} - handles core functionality for this feature.`;
}

function detectComponentType(filePath: string, codeContent: string): string {
  const lowerContent = codeContent.toLowerCase();
  const lowerPath = filePath.toLowerCase();
  
  if (lowerPath.includes('screen') || lowerPath.includes('page') || lowerContent.includes('render')) {
    return 'UI';
  }
  
  if (lowerPath.includes('api') || lowerContent.includes('fetch') || lowerContent.includes('axios')) {
    return 'API';
  }
  
  if (lowerPath.includes('service') || lowerPath.includes('logic')) {
    return 'Logic';
  }
  
  if (lowerPath.includes('animation') || lowerContent.includes('animated')) {
    return 'Animation';
  }
  
  if (lowerPath.includes('config') || lowerPath.includes('settings')) {
    return 'Config';
  }
  
  if (lowerPath.includes('util') || lowerPath.includes('helper')) {
    return 'Utility';
  }
  
  if (lowerPath.includes('test') || lowerPath.includes('spec')) {
    return 'Test';
  }
  
  if (lowerPath.includes('model') || lowerPath.includes('schema')) {
    return 'Data';
  }
  
  return 'Logic';
}

function extractTags(filePath: string, codeContent: string): string[] {
  const tags = new Set<string>();
  const lowerContent = codeContent.toLowerCase();
  const fileName = filePath.split('/').pop()?.toLowerCase() || '';
  
  const keywords = [
    'login', 'auth', 'authentication', 'api', 'fetch', 'http', 'database',
    'query', 'ui', 'component', 'screen', 'page', 'animation', 'transition',
    'bluetooth', 'ble', 'config', 'settings', 'util', 'helper', 'test',
    'navigation', 'router', 'form', 'input', 'button', 'modal', 'dialog',
    'notification', 'alert', 'validation', 'error', 'success'
  ];
  
  keywords.forEach(keyword => {
    if (lowerContent.includes(keyword) || fileName.includes(keyword)) {
      tags.add(keyword);
    }
  });
  
  const fileExt = fileName.split('.').pop();
  if (fileExt) {
    tags.add(fileExt);
  }
  
  return Array.from(tags).slice(0, 10);
}
