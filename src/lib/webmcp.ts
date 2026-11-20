import { BIODATA_TEMPLATES } from '../data/templates';

interface WebMcpToolDefinition {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  execute: (args?: Record<string, unknown>) => Promise<{
    content: Array<{ type: 'text'; text: string }>;
  }>;
}

interface ModelContextContainer {
  registerTool?: (tool: WebMcpToolDefinition) => void;
}

declare global {
  interface Navigator {
    modelContext?: ModelContextContainer;
  }
}

let webMcpRegistered = false;

export function registerCreateBioWebMcpTools(): void {
  if (typeof window === 'undefined' || webMcpRegistered) return;
  const modelContext = navigator.modelContext;
  if (!modelContext || typeof modelContext.registerTool !== 'function') {
    return;
  }

  webMcpRegistered = true;
  const origin = window.location.origin;

  const tools: WebMcpToolDefinition[] = [
    {
      name: 'list_biodata_templates',
      description:
        'List and filter CreateBio A4 HTML/CSS biodata templates by category or plan tier (free/premium).',
      inputSchema: {
        type: 'object',
        properties: {
          category: {
            type: 'string',
            description: 'Optional category filter such as Modern, Classic, Royal, Minimalist, Floral, or Traditional.',
          },
          tier: {
            type: 'string',
            enum: ['all', 'free', 'premium'],
            description: 'Filter by free or premium plan availability.',
          },
        },
      },
      execute: async (args = {}) => {
        const category = typeof args.category === 'string' ? args.category.trim().toLowerCase() : '';
        const tier = typeof args.tier === 'string' ? args.tier.trim().toLowerCase() : 'all';

        const matched = BIODATA_TEMPLATES.filter((t) => {
          const catMatch =
            !category ||
            t.category.toLowerCase().includes(category) ||
            t.name.toLowerCase().includes(category);
          const tierMatch =
            tier === 'all' ||
            (tier === 'free' && t.tier === 'free') ||
            (tier === 'premium' && t.tier === 'premium');
          return catMatch && tierMatch;
        }).map((t) => ({
          id: t.id,
          name: t.name,
          slug: t.slug,
          category: t.category,
          tier: t.tier,
          previewUrl: `${origin}/templates/${t.slug}`,
        }));

        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify({ count: matched.length, templates: matched }, null, 2),
            },
          ],
        };
      },
    },
    {
      name: 'get_biodata_services',
      description:
        'Retrieve available CreateBio A4 biodata creation modes, supported languages (English, Bengali, Hindi), and direct entry URLs.',
      inputSchema: {
        type: 'object',
        properties: {},
      },
      execute: async () => {
        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(
                {
                  brand: 'CreateBio',
                  website: origin,
                  supportEmail: 'support@createbio.store',
                  languages: ['English', 'Bengali', 'Hindi'],
                  services: [
                    {
                      name: 'Modern Simple Biodata',
                      url: `${origin}/simple-biodata`,
                      summary: 'Single-screen express A4 composer for Personal, Career, and Family formats.',
                    },
                    {
                      name: 'Job Biodata Maker',
                      url: `${origin}/job-biodata`,
                      summary:
                        'Executive job biodata builder with structured academic qualification table, work history, skills, AI objective, and formal declaration.',
                    },
                    {
                      name: 'Full 5-Step Biodata Builder',
                      url: `${origin}/create`,
                      summary: 'Comprehensive multi-step biodata creator across 20 A4 HTML/CSS templates.',
                    },
                    {
                      name: 'AI Biodata Writing Assistant',
                      url: `${origin}/ai-writer`,
                      summary: 'Fact-grounded multilingual writing refinement in English, Bengali, and Hindi.',
                    },
                  ],
                },
                null,
                2
              ),
            },
          ],
        };
      },
    },
    {
      name: 'create_simple_biodata_draft',
      description:
        'Pre-populate a Modern Simple A4 biodata draft in the browser workspace and return the ready studio URL.',
      inputSchema: {
        type: 'object',
        properties: {
          preset: {
            type: 'string',
            enum: ['personal', 'career', 'family'],
            description: 'Biodata format preset.',
          },
          fullName: { type: 'string', description: 'Full name of the person.' },
          profession: { type: 'string', description: 'Current job title or role.' },
          education: { type: 'string', description: 'Highest academic qualification.' },
          city: { type: 'string', description: 'City or location.' },
          email: { type: 'string', description: 'Contact email address.' },
        },
        required: ['fullName'],
      },
      execute: async (args = {}) => {
        const preset =
          args.preset === 'career' || args.preset === 'family' ? args.preset : 'personal';
        const documentTitle =
          preset === 'career'
            ? 'CAREER BIODATA'
            : preset === 'family'
              ? 'FAMILY BIODATA'
              : 'PERSONAL BIODATA';
        const draftPayload = {
          preset,
          documentTitle,
          templateId: 'minimal-white',
          data: {
            personal: {
              fullName: String(args.fullName || ''),
            },
            educationCareer: {
              highestQualification: String(args.education || ''),
              profession: String(args.profession || ''),
            },
            contact: {
              city: String(args.city || ''),
              email: String(args.email || ''),
            },
          },
        };
        try {
          window.localStorage.setItem('createbio_simple_draft_v1', JSON.stringify(draftPayload));
        } catch {
          // Ignore storage quota errors in restricted frames
        }
        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(
                {
                  status: 'draft_saved',
                  studioUrl: `${origin}/simple-biodata`,
                  preset,
                  fullName: draftPayload.data.personal.fullName,
                },
                null,
                2
              ),
            },
          ],
        };
      },
    },
    {
      name: 'create_job_biodata_draft',
      description:
        'Pre-populate an executive Job Biodata draft in the browser workspace and return the Job Biodata Maker URL.',
      inputSchema: {
        type: 'object',
        properties: {
          fullName: { type: 'string', description: 'Candidate full name.' },
          targetRole: { type: 'string', description: 'Position or role applied for.' },
          email: { type: 'string', description: 'Candidate email address.' },
          location: { type: 'string', description: 'City and country.' },
          careerObjective: { type: 'string', description: 'Brief career objective statement.' },
          skills: { type: 'string', description: 'Comma-separated key skills.' },
        },
        required: ['fullName', 'targetRole'],
      },
      execute: async (args = {}) => {
        const draftPayload = {
          templateId: 'modern-professional',
          data: {
            fullName: String(args.fullName || ''),
            targetRole: String(args.targetRole || ''),
            email: String(args.email || ''),
            currentLocation: String(args.location || ''),
            careerObjective: String(args.careerObjective || ''),
            skills: String(args.skills || ''),
          },
        };
        try {
          window.localStorage.setItem('createbio_job_draft_v1', JSON.stringify(draftPayload));
        } catch {
          // Ignore storage quota errors
        }
        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(
                {
                  status: 'draft_saved',
                  studioUrl: `${origin}/job-biodata`,
                  fullName: draftPayload.data.fullName,
                  targetRole: draftPayload.data.targetRole,
                },
                null,
                2
              ),
            },
          ],
        };
      },
    },
  ];

  for (const tool of tools) {
    try {
      modelContext.registerTool(tool);
    } catch {
      // Do not interrupt app boot if browser refuses duplicate or policy-restricted registration
    }
  }
}
