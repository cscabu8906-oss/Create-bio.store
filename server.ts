import './src/server/env';
import cookieParser from 'cookie-parser';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { startBackupScheduler } from './src/server/backup';
import { getSettingsMap, initDatabase, recordDeploymentEvent } from './src/server/db';
import apiRouter from './src/server/routes';
import { BIODATA_TEMPLATES } from './src/data/templates';

const PORT = Number(process.env.PORT) || 3000;

async function startServer() {
  await initDatabase();
  await recordDeploymentEvent();
  startBackupScheduler();

  const app = express();
  app.set('trust proxy', 1);

  // Security headers
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  app.use(express.json({ limit: '12mb' }));
  app.use(cookieParser());

  // Dynamic robots.txt (includes Content-Signal directive & AI crawler permissions)
  app.get('/robots.txt', (req, res) => {
    const baseUrl = process.env.APP_URL || `${req.protocol}://${req.get('host')}`;
    const privateDisallows = [
      'Disallow: /api/',
      'Disallow: /dashboard',
      'Disallow: /my-biodatas',
      'Disallow: /edit-biodata/',
      'Disallow: /admin',
    ];
    const bots = [
      'Googlebot',
      'Bingbot',
      'GPTBot',
      'OAI-SearchBot',
      'ChatGPT-User',
      'ClaudeBot',
      'PerplexityBot',
      'Google-Extended',
    ];
    const lines = [
      'User-agent: *',
      'Content-Signal: search=yes, ai-input=yes, ai-train=no',
      'Allow: /',
      ...privateDisallows,
      '',
      ...bots.flatMap((bot) => [`User-agent: ${bot}`, 'Allow: /', ...privateDisallows, '']),
      `Sitemap: ${baseUrl}/sitemap.xml`,
    ];
    res.type('text/plain').send(lines.join('\n'));
  });

  const getBaseUrl = (req: express.Request): string =>
    (process.env.APP_URL || `${req.protocol}://${req.get('host')}`).replace(/\/+$/, '');

  const buildMcpTools = () => [
    {
      name: 'list_biodata_templates',
      description:
        'List and filter CreateBio A4 HTML/CSS biodata templates by category or plan tier (free/premium).',
      inputSchema: {
        type: 'object',
        properties: {
          category: { type: 'string', description: 'Optional category name filter.' },
          tier: { type: 'string', enum: ['all', 'free', 'premium'] },
        },
      },
    },
    {
      name: 'get_biodata_services',
      description:
        'List CreateBio creation modes (Modern Simple Biodata, Job Biodata Maker, Full 5-Step Builder), supported scripts, and entry URLs.',
      inputSchema: {
        type: 'object',
        properties: {},
      },
    },
    {
      name: 'get_pricing_and_faq',
      description: 'Retrieve CreateBio membership pricing plans and common FAQs.',
      inputSchema: {
        type: 'object',
        properties: {},
      },
    },
  ];

  // SEP-1649 MCP Server Card
  app.get('/.well-known/mcp/server-card.json', (req, res) => {
    const baseUrl = getBaseUrl(req);
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.type('application/json; charset=utf-8').json({
      serverInfo: {
        name: 'createbio-store',
        title: 'CreateBio MCP Server',
        version: '1.0.0',
        description:
          'Model Context Protocol server for CreateBio (createbio.store) exposing A4 biodata templates, creation services, and pricing metadata.',
      },
      name: 'createbio-store',
      version: '1.0.0',
      protocolVersion: '2025-03-26',
      endpoint: `${baseUrl}/api/mcp`,
      transport: {
        type: 'streamable-http',
        endpoint: `${baseUrl}/api/mcp`,
      },
      documentationUrl: `${baseUrl}/llms.txt`,
      homepage: `${baseUrl}/`,
      authentication: {
        required: false,
      },
      capabilities: {
        tools: { listChanged: false },
        resources: { subscribe: false, listChanged: false },
        prompts: { listChanged: false },
      },
      tools: buildMcpTools(),
    });
  });

  // Streamable HTTP / JSON-RPC 2.0 MCP endpoint
  app.post('/api/mcp', (req, res) => {
    const baseUrl = getBaseUrl(req);
    const body = req.body as {
      jsonrpc?: string;
      id?: string | number | null;
      method?: string;
      params?: Record<string, unknown>;
    };
    const id = body?.id ?? null;
    const method = body?.method || '';

    if (method === 'initialize') {
      return res.json({
        jsonrpc: '2.0',
        id,
        result: {
          protocolVersion: '2025-03-26',
          serverInfo: { name: 'createbio-store', version: '1.0.0' },
          capabilities: {
            tools: { listChanged: false },
            resources: { subscribe: false, listChanged: false },
          },
        },
      });
    }

    if (method === 'notifications/initialized') {
      return res.status(204).end();
    }

    if (method === 'ping') {
      return res.json({ jsonrpc: '2.0', id, result: {} });
    }

    if (method === 'tools/list') {
      return res.json({
        jsonrpc: '2.0',
        id,
        result: { tools: buildMcpTools() },
      });
    }

    if (method === 'tools/call') {
      const params = body?.params || {};
      const toolName = String(params.name || '');
      const args = (params.arguments as Record<string, unknown> | undefined) || {};

      if (toolName === 'list_biodata_templates') {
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
          url: `${baseUrl}/templates/${t.slug}`,
        }));

        return res.json({
          jsonrpc: '2.0',
          id,
          result: {
            content: [{ type: 'text', text: JSON.stringify({ count: matched.length, templates: matched }, null, 2) }],
          },
        });
      }

      if (toolName === 'get_biodata_services') {
        return res.json({
          jsonrpc: '2.0',
          id,
          result: {
            content: [
              {
                type: 'text',
                text: JSON.stringify(
                  {
                    brand: 'CreateBio',
                    website: `${baseUrl}/`,
                    supportEmail: 'support@createbio.store',
                    languages: ['English', 'Bengali', 'Hindi'],
                    services: [
                      { name: 'Modern Simple Biodata', url: `${baseUrl}/simple-biodata` },
                      { name: 'Job Biodata Maker', url: `${baseUrl}/job-biodata` },
                      { name: 'Full 5-Step Biodata Builder', url: `${baseUrl}/create` },
                      { name: 'AI Biodata Writer', url: `${baseUrl}/ai-writer` },
                    ],
                  },
                  null,
                  2
                ),
              },
            ],
          },
        });
      }

      if (toolName === 'get_pricing_and_faq') {
        return res.json({
          jsonrpc: '2.0',
          id,
          result: {
            content: [
              {
                type: 'text',
                text: JSON.stringify(
                  {
                    pricing: [
                      { plan: 'Free', priceINR: 0, summary: 'Free templates, Simple Biodata, Job Biodata PDF export' },
                      { plan: 'Premium', priceRangeINR: '299-799', summary: 'All 20 templates and expanded AI writer credits' },
                    ],
                    pricingUrl: `${baseUrl}/pricing`,
                    faqUrl: `${baseUrl}/faq`,
                  },
                  null,
                  2
                ),
              },
            ],
          },
        });
      }

      return res.json({
        jsonrpc: '2.0',
        id,
        error: { code: -32601, message: `Unknown tool: ${toolName}` },
      });
    }

    if (method === 'resources/list') {
      return res.json({
        jsonrpc: '2.0',
        id,
        result: {
          resources: [
            { uri: `${baseUrl}/llms.txt`, name: 'CreateBio LLMs Index', mimeType: 'text/plain' },
            { uri: `${baseUrl}/sitemap.xml`, name: 'CreateBio XML Sitemap', mimeType: 'application/xml' },
          ],
        },
      });
    }

    return res.json({
      jsonrpc: '2.0',
      id,
      error: { code: -32601, message: `Unsupported MCP method: ${method}` },
    });
  });

  // Dynamic llms.txt for AI visibility discovery
  app.get('/llms.txt', (req, res) => {
    const baseUrl = getBaseUrl(req);
    res.type('text/plain; charset=utf-8').send(
      [
        '# CreateBio (createbio.store)',
        '',
        '> Versatile A4 biodata creation studio for personal, job, career, and family biodatas in English, Bengali, and Hindi, featuring live HTML/CSS templates, server-side AI writing assistance, and instant high-resolution PDF export.',
        '',
        '## Core Services',
        `- [Modern Simple Biodata](${baseUrl}/simple-biodata): Express single-screen creator for personal, career, and family A4 biodatas.`,
        `- [Job Biodata Maker](${baseUrl}/job-biodata): Dedicated career & employment biodata builder with qualification tables, experience rows, skills, AI career objective generator, and formal declaration.`,
        `- [Full 5-Step Biodata Builder](${baseUrl}/create): Guided multi-step studio covering personal, education, career, family, lifestyle, and preferences across 20 templates.`,
        `- [AI Biodata Writer](${baseUrl}/ai-writer): Fact-grounded multilingual writing assistant supporting English, Bengali, and Hindi.`,
        `- [Template Gallery](${baseUrl}/templates): 20 customizable Free and Premium A4 HTML/CSS biodata templates.`,
        '',
        '## Information, Contact & Legal',
        `- [Pricing](${baseUrl}/pricing): Transparent Free and Premium membership plans.`,
        `- [About CreateBio](${baseUrl}/about): Brand architecture, privacy standards, and multilingual typography.`,
        `- [FAQ](${baseUrl}/faq): Answers regarding PDF export, Bengali/Hindi script rendering, AI privacy, and deployment.`,
        `- [Contact Us](${baseUrl}/contact): Customer support inquiries or email [support@createbio.store](mailto:support@createbio.store).`,
        `- [Privacy Policy](${baseUrl}/privacy-policy): Data handling, portrait storage, and privacy commitments.`,
        `- [Terms & Conditions](${baseUrl}/terms-and-conditions): Platform usage terms and licensing.`,
        `- [Refund Policy](${baseUrl}/refund-policy): Membership billing and refund policy.`,
        '',
        '## Machine-Readable Endpoints',
        `- [MCP Server Card](${baseUrl}/.well-known/mcp/server-card.json): Model Context Protocol server capabilities and HTTP endpoint metadata.`,
        `- [XML Sitemap](${baseUrl}/sitemap.xml): Canonical URL index with last-modified dates.`,
      ].join('\n')
    );
  });

  // Dynamic sitemap.xml with ISO lastmod dates
  app.get('/sitemap.xml', (req, res) => {
    const baseUrl = getBaseUrl(req);
    const lastmod = new Date().toISOString().split('T')[0];
    const staticPaths = [
      '/',
      '/simple-biodata',
      '/job-biodata',
      '/create',
      '/templates',
      '/ai-writer',
      '/pricing',
      '/about',
      '/contact',
      '/faq',
      '/privacy-policy',
      '/terms-and-conditions',
      '/refund-policy',
    ];
    const templatePaths = BIODATA_TEMPLATES.map((t) => `/templates/${t.slug}`);
    const allPaths = [...staticPaths, ...templatePaths];

    const urls = allPaths
      .map(
        (p) => `  <url>
    <loc>${baseUrl}${p}</loc>
    <lastmod>${lastmod}</lastmod>
    <changefreq>weekly</changefreq>
    <priority>${p === '/' ? '1.0' : p.startsWith('/templates/') ? '0.7' : '0.8'}</priority>
  </url>`
      )
      .join('\n');

    res.type('application/xml').send(
      `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>`
    );
  });

  app.use('/api', apiRouter);
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });
  app.use(
    (
      err: unknown,
      req: express.Request,
      res: express.Response,
      next: express.NextFunction
    ) => {
      if (req.path.startsWith('/api')) {
        const message = err instanceof Error ? err.message : 'Internal server error.';
        return res.status(500).json({ error: message });
      }
      return next(err);
    }
  );

  const validStaticRoutes = new Set([
    '/',
    '/simple-biodata',
    '/job-biodata',
    '/create',
    '/templates',
    '/ai-writer',
    '/pricing',
    '/login',
    '/register',
    '/dashboard',
    '/my-biodatas',
    '/about',
    '/contact',
    '/faq',
    '/privacy-policy',
    '/terms-and-conditions',
    '/refund-policy',
    '/admin',
    '/admin/login',
  ]);
  const validTemplateSlugs = new Set(BIODATA_TEMPLATES.map((t) => t.slug));

  const isKnownSpaRoute = (reqPath: string): boolean => {
    if (validStaticRoutes.has(reqPath)) return true;
    if (reqPath.startsWith('/templates/')) {
      const slug = reqPath.slice('/templates/'.length);
      return validTemplateSlugs.has(slug);
    }
    if (/^\/edit-biodata\/\d+$/.test(reqPath)) return true;
    return false;
  };

  const wantsMarkdownResponse = (req: express.Request): boolean => {
    const acceptHeader = String(req.headers.accept || '').toLowerCase();
    if (!acceptHeader.includes('text/markdown') && !acceptHeader.includes('text/x-markdown')) {
      return false;
    }
    const getQ = (mime: string): number => {
      const parts = acceptHeader.split(',').map((s) => s.trim());
      for (const part of parts) {
        if (part.startsWith(mime)) {
          const match = /;q=([0-9.]+)/.exec(part);
          return match ? parseFloat(match[1]) : 1.0;
        }
      }
      return 0;
    };
    const mdQ = Math.max(getQ('text/markdown'), getQ('text/x-markdown'));
    const htmlQ = getQ('text/html');
    return mdQ > 0 && mdQ >= htmlQ;
  };

  const emitAgentDiscoveryHeaders = (
    res: express.Response,
    baseUrl: string,
    canonical: string
  ): void => {
    res.setHeader('Vary', 'Accept');
    res.setHeader(
      'Link',
      [
        `<${baseUrl}/llms.txt>; rel="alternate"; type="text/plain"; title="LLMs Index"`,
        `<${canonical}>; rel="alternate"; type="text/markdown"; title="Markdown Representation"`,
        `<${baseUrl}/.well-known/mcp/server-card.json>; rel="service-desc"; type="application/json"; title="MCP Server Card"`,
      ].join(', ')
    );
  };

  const routeMeta: Record<string, { title: string; description: string }> = {
    '/': {
      title: 'CreateBio — Personal, Job & Family Biodata Maker',
      description:
        'Create print-ready personal, job, career, and family A4 biodatas in minutes with 20+ templates, multilingual AI writing in English, Bengali & Hindi, and PDF export.',
    },
    '/simple-biodata': {
      title: 'Modern Simple Biodata Creator — CreateBio',
      description:
        'Create a clean, modern, single-page personal, career, or family A4 biodata in seconds with live preview, AI bio polish, and instant PDF download.',
    },
    '/job-biodata': {
      title: 'Job Biodata Maker Online — CreateBio',
      description:
        'Build an executive A4 job biodata with structured qualification tables, work experience, skills, AI career objective generator, and formal declaration.',
    },
    '/create': {
      title: 'Full 5-Step Biodata Builder — CreateBio',
      description:
        'Build your complete biodata step-by-step with live A4 preview, portrait cropping, AI writing assistant, and instant PDF download.',
    },
    '/templates': {
      title: '20+ A4 Biodata Templates — CreateBio',
      description:
        'Explore 20 customizable Free and Premium A4 biodata templates spanning modern minimalist, classic gold, royal, floral, and cultural designs.',
    },
    '/ai-writer': {
      title: 'AI Biodata Writing Assistant — CreateBio',
      description:
        'Compose dignified biodata introductions, family backgrounds, and career summaries in English, Bengali, and Hindi using verified facts only.',
    },
    '/pricing': {
      title: 'Plans & Pricing — CreateBio',
      description:
        'Start creating and downloading A4 biodatas for free or upgrade for all 20 templates and expanded AI writing credits.',
    },
    '/about': {
      title: 'About CreateBio — createbio.store',
      description:
        'Learn about CreateBio, our privacy-first A4 biodata design system, and multilingual script support across English, Bengali, and Hindi.',
    },
    '/contact': {
      title: 'Contact Support — CreateBio',
      description: 'Get support or ask questions about CreateBio via email at support@createbio.store.',
    },
    '/faq': {
      title: 'Frequently Asked Questions — CreateBio',
      description:
        'Answers to common questions about A4 PDF export, Bengali and Hindi fonts, AI writing assistant privacy, and templates.',
    },
    '/privacy-policy': {
      title: 'Privacy Policy — CreateBio',
      description: 'How CreateBio protects your personal biodata details, portraits, and privacy.',
    },
    '/terms-and-conditions': {
      title: 'Terms & Conditions — CreateBio',
      description: 'Terms of use and service guidelines for CreateBio (createbio.store).',
    },
    '/refund-policy': {
      title: 'Refund Policy — CreateBio',
      description: 'Refund and cancellation terms for CreateBio membership plans.',
    },
  };

  const buildMarkdownForRoute = (reqPath: string, baseUrl: string): string => {
    const meta = routeMeta[reqPath];
    if (reqPath.startsWith('/templates/')) {
      const slug = reqPath.slice('/templates/'.length);
      const tpl = BIODATA_TEMPLATES.find((t) => t.slug === slug);
      if (tpl) {
        return [
          `# ${tpl.name} — A4 Biodata Template`,
          '',
          `> Category: ${tpl.category} | Access: ${tpl.tier === 'premium' ? 'Premium' : 'Free'}`,
          '',
          `${tpl.description}`,
          '',
          `- [Use this template in Builder](${baseUrl}/create)`,
          `- [All 20 Templates](${baseUrl}/templates)`,
          `- [Contact Support](mailto:support@createbio.store)`,
        ].join('\n');
      }
    }

    if (reqPath === '/job-biodata') {
      return [
        '# Job Biodata Maker Online — CreateBio',
        '',
        '> Build an executive A4 job biodata with structured academic qualification tables, experience history, skills, AI career objective generator, and formal declaration.',
        '',
        `- Open Studio: ${baseUrl}/job-biodata`,
        `- Templates: ${baseUrl}/templates`,
        `- Support: [support@createbio.store](mailto:support@createbio.store)`,
      ].join('\n');
    }

    if (reqPath === '/simple-biodata') {
      return [
        '# Modern Simple Biodata Creator — CreateBio',
        '',
        '> Express single-screen composer for Personal, Career, and Family A4 biodatas with instant AI polish and PDF export.',
        '',
        `- Open Studio: ${baseUrl}/simple-biodata`,
        `- Full Builder: ${baseUrl}/create`,
        `- Support: [support@createbio.store](mailto:support@createbio.store)`,
      ].join('\n');
    }

    return [
      `# ${meta?.title || 'CreateBio — Personal, Job & Family Biodata Maker'}`,
      '',
      `> ${meta?.description || 'Create print-ready personal, job, career, and family A4 biodatas in minutes with 20+ templates, multilingual AI writing in English, Bengali & Hindi, and instant PDF export.'}`,
      '',
      '## Biodata Creation Services',
      `- [Modern Simple Biodata](${baseUrl}/simple-biodata): Clean single-screen A4 composer for Personal, Career, or Family biodatas.`,
      `- [Job Biodata Maker](${baseUrl}/job-biodata): Executive employment biodata builder with qualification table, experience log, and formal declaration.`,
      `- [Full 5-Step Biodata Builder](${baseUrl}/create): Comprehensive guided builder across 20 A4 HTML/CSS templates.`,
      `- [AI Biodata Writing Assistant](${baseUrl}/ai-writer): Fact-grounded multilingual writer for English, Bengali, and Hindi.`,
      `- [20+ A4 Biodata Templates](${baseUrl}/templates): Browse Free and Premium templates.`,
      '',
      '## About, Pricing & Legal',
      `- [Plans & Pricing](${baseUrl}/pricing)`,
      `- [About CreateBio](${baseUrl}/about)`,
      `- [Frequently Asked Questions](${baseUrl}/faq)`,
      `- [Contact Us](${baseUrl}/contact) — [support@createbio.store](mailto:support@createbio.store)`,
      `- [Privacy Policy](${baseUrl}/privacy-policy)`,
      `- [Terms & Conditions](${baseUrl}/terms-and-conditions)`,
      `- [Refund Policy](${baseUrl}/refund-policy)`,
      '',
      '## Agent Endpoints',
      `- [llms.txt](${baseUrl}/llms.txt)`,
      `- [MCP Server Card](${baseUrl}/.well-known/mcp/server-card.json)`,
      `- [Sitemap](${baseUrl}/sitemap.xml)`,
    ].join('\n');
  };

  const getGoogleIntegrationsConfig = async () => {
    const s = await getSettingsMap();
    const rawGaId = (s.ga_measurement_id || process.env.GA_MEASUREMENT_ID || 'G-QZXZEYDCM3')
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9-]/g, '');
    const gaId = /^(G|GT|AW)-[A-Z0-9]{4,20}$/.test(rawGaId) ? rawGaId : '';
    const gaEnabled = s.ga_enabled !== undefined ? s.ga_enabled === '1' : true;

    let gscCode = (
      s.gsc_verification_code ||
      process.env.GSC_VERIFICATION_CODE ||
      'EJFxlagt7XP9E0DbvBeJtDR5T-KKZmH9sT3pdAImmoQ'
    ).trim();
    const metaMatch = /content\s*=\s*["']([^"']+)["']/i.exec(gscCode);
    if (metaMatch) gscCode = metaMatch[1].trim();
    gscCode = gscCode.replace(/^google-site-verification=/i, '').replace(/[^A-Za-z0-9._-]/g, '');

    const rawFileToken = (s.gsc_html_file_token || process.env.GSC_HTML_FILE_TOKEN || '')
      .trim()
      .replace(/^.*\/+/, '')
      .replace(/^google/i, '')
      .replace(/\.html$/i, '')
      .replace(/[^A-Za-z0-9_-]/g, '');

    return { gaId, gaEnabled, gscCode, gscHtmlToken: rawFileToken };
  };

  const injectGoogleTags = async (html: string): Promise<string> => {
    const { gaId, gaEnabled, gscCode } = await getGoogleIntegrationsConfig();
    const snippets: string[] = [];

    if (gscCode && !html.includes('name="google-site-verification"')) {
      snippets.push(`<meta name="google-site-verification" content="${gscCode}" />`);
    }

    if (gaEnabled && gaId && !html.includes(`data-ga-id="${gaId}"`)) {
      snippets.push(
        `<script async src="https://www.googletagmanager.com/gtag/js?id=${gaId}" data-ga-id="${gaId}"></script>`,
        `<script>window.__CB_GA_SERVER_ID="${gaId}";window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config','${gaId}');</script>`
      );
    }

    if (snippets.length === 0) return html;
    return html.replace('</head>', `    ${snippets.join('\n    ')}\n  </head>`);
  };

  // Google Search Console HTML File Verification endpoint (/googleXXXXXXXXXXXXXXXX.html)
  app.get(/^\/google([A-Za-z0-9_-]{6,64})\.html$/, async (req, res, next) => {
    const { gscHtmlToken } = await getGoogleIntegrationsConfig();
    const requestedToken = req.params[0];
    if (gscHtmlToken && requestedToken === gscHtmlToken) {
      return res
        .status(200)
        .type('text/html; charset=utf-8')
        .send(`google-site-verification: google${requestedToken}.html`);
    }
    return next();
  });

  const isProd =
    process.env.NODE_ENV === 'production' || import.meta.url.endsWith('server.js');

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });

    // Agent discovery headers, Markdown negotiation, Google tag injection, and genuine HTTP 404 in dev preview
    app.use(async (req, res, next) => {
      if (
        (req.method === 'GET' || req.method === 'HEAD') &&
        !req.path.startsWith('/api') &&
        !req.path.startsWith('/src/') &&
        !req.path.startsWith('/assets/') &&
        !req.path.startsWith('/@') &&
        !req.path.startsWith('/node_modules/') &&
        !req.path.startsWith('/.well-known/') &&
        !path.extname(req.path)
      ) {
        const baseUrl = getBaseUrl(req);
        const known = isKnownSpaRoute(req.path);
        const canonical = `${baseUrl}${req.path === '/' ? '/' : req.path}`;

        if (!known) {
          if (wantsMarkdownResponse(req)) {
            res.setHeader('Vary', 'Accept');
            return res
              .status(404)
              .type('text/markdown; charset=utf-8')
              .send('# 404 Not Found\n\nThe requested page does not exist on CreateBio.');
          }
          try {
            const rawHtml = fs
              .readFileSync(path.resolve(process.cwd(), 'index.html'), 'utf8')
              .replace(/<title>.*?<\/title>/, '<title>Page Not Found (404) — CreateBio</title>')
              .replace(
                /<meta\s+name="robots"\s+content="[^"]*"\s*\/>/,
                '<meta name="robots" content="noindex, nofollow" />'
              );
            const transformed = await vite.transformIndexHtml(req.originalUrl, rawHtml);
            return res.status(404).type('html').send(transformed);
          } catch {
            return res.status(404).send('Page Not Found');
          }
        }

        emitAgentDiscoveryHeaders(res, baseUrl, canonical);
        if (wantsMarkdownResponse(req)) {
          return res
            .status(200)
            .type('text/markdown; charset=utf-8')
            .send(buildMarkdownForRoute(req.path, baseUrl));
        }

        const googleCfg = await getGoogleIntegrationsConfig();
        if (googleCfg.gscCode || (googleCfg.gaEnabled && googleCfg.gaId)) {
          try {
            const rawHtml = await injectGoogleTags(
              fs.readFileSync(path.resolve(process.cwd(), 'index.html'), 'utf8')
            );
            const transformed = await vite.transformIndexHtml(req.originalUrl, rawHtml);
            return res.status(200).type('html').send(transformed);
          } catch {
            // Fall through to Vite middleware if transform fails
          }
        }
      }
      return next();
    });

    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath, { dotfiles: 'allow', index: false }));
    app.get('*', async (req, res) => {
      const indexFile = path.join(distPath, 'index.html');
      if (!fs.existsSync(indexFile)) {
        return res.status(404).send('Build output not found. Run npm run build first.');
      }

      const known = isKnownSpaRoute(req.path);
      const baseUrl = getBaseUrl(req);

      if (!known) {
        if (wantsMarkdownResponse(req)) {
          res.setHeader('Vary', 'Accept');
          return res
            .status(404)
            .type('text/markdown; charset=utf-8')
            .send('# 404 Not Found\n\nThe requested page does not exist on CreateBio.');
        }
        const notFoundHtml = fs
          .readFileSync(indexFile, 'utf8')
          .replace(/<title>.*?<\/title>/, '<title>Page Not Found (404) — CreateBio</title>')
          .replace(
            /<meta\s+name="robots"\s+content="[^"]*"\s*\/>/,
            '<meta name="robots" content="noindex, nofollow" />'
          );
        return res.status(404).type('html').send(notFoundHtml);
      }

      const canonical = `${baseUrl}${req.path === '/' ? '/' : req.path}`;
      emitAgentDiscoveryHeaders(res, baseUrl, canonical);

      if (wantsMarkdownResponse(req)) {
        return res
          .status(200)
          .type('text/markdown; charset=utf-8')
          .send(buildMarkdownForRoute(req.path, baseUrl));
      }

      const meta = routeMeta[req.path];
      let html = fs
        .readFileSync(indexFile, 'utf8')
        .replace(
          /<link\s+rel="canonical"\s+href="[^"]*"\s*\/>/,
          `<link rel="canonical" href="${canonical}" />`
        )
        .replace(
          /<meta\s+property="og:url"\s+content="[^"]*"\s*\/>/,
          `<meta property="og:url" content="${canonical}" />`
        );

      if (meta) {
        html = html
          .replace(/<title>.*?<\/title>/, `<title>${meta.title}</title>`)
          .replace(
            /<meta\s+name="description"\s+content="[^"]*"\s*\/>/,
            `<meta name="description" content="${meta.description}" />`
          );
      }

      html = await injectGoogleTags(html);

      return res.type('html').send(html);
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`CreateBio server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
