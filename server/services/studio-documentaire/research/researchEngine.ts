/**
 * Simplify Studio Documentaire — Independent External Web Research & Bibliography Engine
 *
 * Strictly independent of OpenAI / Gemini AI providers.
 * - Supports server-side Web Search APIs: Tavily (`TAVILY_API_KEY`), Serper (`SERPER_API_KEY`), Brave (`BRAVE_SEARCH_API_KEY`).
 * - Also queries real, public verifiable academic/reference APIs (OpenAlex, Crossref, Wikipedia) so genuine
 *   peer-reviewed articles, DOIs, and reference pages work even before a paid web search API key is set.
 * - Hardened against SSRF when fetching accessible page text.
 * - NEVER fabricates URLs, DOIs, authors, dates, or citations.
 */

import {
  assertSafeOutboundUrl,
  isBlockedHostnameSync,
  safeFetchWithRedirectGuard,
} from '../../security/ssrfGuard.ts';
import type {
  StudioBibliographyStyle,
  StudioSourceRecord,
} from '../studioTypes.ts';

export interface ResearchProviderStatus {
  tavilyConfigured: boolean;
  serperConfigured: boolean;
  braveConfigured: boolean;
  generalWebSearchConfigured: boolean;
  openAcademicSourcesActive: boolean;
  activeProviders: string[];
  missingGeneralWebKeys: string[];
}

export interface RawResearchHit {
  title: string;
  url: string;
  domain: string;
  author: string;
  publicationDate: string;
  provider: string;
  queryUsed: string;
  snippet: string;
  extractedContent: string;
  doi: string;
  verificationStatus: 'verified' | 'unverified';
}

function readCleanKey(val: string | undefined): string {
  const s = String(val || '').trim();
  if (!s || /^MY_[A-Z_]+$/i.test(s)) return '';
  return s;
}

export function getResearchConfigurationStatus(): ResearchProviderStatus {
  const tavily = Boolean(readCleanKey(process.env.TAVILY_API_KEY));
  const serper = Boolean(readCleanKey(process.env.SERPER_API_KEY));
  const brave = Boolean(readCleanKey(process.env.BRAVE_SEARCH_API_KEY));

  const activeProviders: string[] = [];
  if (tavily) activeProviders.push('tavily');
  if (serper) activeProviders.push('serper');
  if (brave) activeProviders.push('brave');
  // Open verifiable academic/reference APIs always available over HTTPS
  activeProviders.push('openalex', 'crossref', 'wikipedia');

  const missingGeneralWebKeys: string[] = [];
  if (!tavily) missingGeneralWebKeys.push('TAVILY_API_KEY');
  if (!serper) missingGeneralWebKeys.push('SERPER_API_KEY');
  if (!brave) missingGeneralWebKeys.push('BRAVE_SEARCH_API_KEY');

  return {
    tavilyConfigured: tavily,
    serperConfigured: serper,
    braveConfigured: brave,
    generalWebSearchConfigured: tavily || serper || brave,
    openAcademicSourcesActive: true,
    activeProviders,
    missingGeneralWebKeys,
  };
}

// ---------------------------------------------------------------------------
// SSRF-Safe URL validation & accessible HTML page extractor
// ---------------------------------------------------------------------------

function isPrivateOrBlockedHost(hostname: string): boolean {
  return isBlockedHostnameSync(hostname);
}

export function extractDomainSafe(urlStr: string): string {
  try {
    const u = new URL(urlStr);
    return u.hostname.replace(/^www\./i, '');
  } catch {
    return '';
  }
}

export async function fetchAccessiblePageTextSafe(urlStr: string, maxChars = 4500): Promise<string> {
  try {
    const parsed = await assertSafeOutboundUrl(urlStr);
    if (isPrivateOrBlockedHost(parsed.hostname)) return '';

    const res = await safeFetchWithRedirectGuard(
      parsed.toString(),
      {
        method: 'GET',
        headers: {
          'User-Agent': 'SimplifyStudioDocumentaireBot/1.0 (+https://simplify.app)',
          Accept: 'text/html,application/xhtml+xml,text/plain;q=0.9',
        },
      },
      { maxRedirects: 3, timeoutMs: 7000 }
    );

    if (!res.ok) return '';

    const contentType = String(res.headers.get('content-type') || '').toLowerCase();
    if (!contentType.includes('text/html') && !contentType.includes('text/plain')) {
      return '';
    }

    const raw = (await res.text()).slice(0, 120000);
    const stripped = raw
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<nav[\s\S]*?<\/nav>/gi, ' ')
      .replace(/<footer[\s\S]*?<\/footer>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&nbsp;/g, ' ')
      .replace(/&amp;/g, '&')
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/\s+/g, ' ')
      .trim();

    return stripped.slice(0, maxChars);
  } catch {
    return '';
  }
}

// ---------------------------------------------------------------------------
// Deterministic Bibliography Formatter (APA, MLA, Chicago, Harvard, IEEE, Vancouver)
// ---------------------------------------------------------------------------

export function formatAllBibliographyStyles(source: {
  title: string;
  url: string;
  domain: string;
  author: string;
  publicationDate: string;
  accessedAt: string;
  doi?: string;
}): Record<StudioBibliographyStyle, string> {
  const author = (source.author || source.domain || 'Organisation / Auteur non précisé').trim();
  const yearMatch = String(source.publicationDate || '').match(/\b(19|20)\d{2}\b/);
  const year = yearMatch ? yearMatch[0] : 's.d.';
  const title = source.title.trim().replace(/\.$/, '');
  const site = source.domain || 'Source web';
  const accessedDate = (() => {
    try {
      return new Date(source.accessedAt || Date.now()).toISOString().slice(0, 10);
    } catch {
      return new Date().toISOString().slice(0, 10);
    }
  })();
  const doiLink = source.doi ? `https://doi.org/${source.doi.replace(/^https?:\/\/doi\.org\//i, '')}` : '';
  const refLink = doiLink || source.url;

  return {
    APA: `${author} (${year}). ${title}. ${site}. Consulté le ${accessedDate}, sur ${refLink}`,
    MLA: `${author}. « ${title}. » ${site}, ${year}, ${refLink}. Consulté le ${accessedDate}.`,
    Chicago: `${author}. ${year}. « ${title}. » ${site}. Consulté le ${accessedDate}. ${refLink}.`,
    Harvard: `${author} (${year}) '${title}', ${site}. Disponible sur : ${refLink} (Consulté le : ${accessedDate}).`,
    IEEE: `${author}, « ${title}, » ${site}, ${year}. [En ligne]. Disponible : ${refLink}. [Consulté le : ${accessedDate}].`,
    Vancouver: `${author}. ${title} [Internet]. ${site}; ${year} [cité le ${accessedDate}]. Disponible sur : ${refLink}`,
  };
}

// ---------------------------------------------------------------------------
// Individual Search Connectors
// ---------------------------------------------------------------------------

async function searchTavily(query: string, maxResults = 5): Promise<RawResearchHit[]> {
  const apiKey = readCleanKey(process.env.TAVILY_API_KEY);
  if (!apiKey) return [];
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const res = await fetch('https://api.tavily.com/search', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        api_key: apiKey,
        query,
        search_depth: 'basic',
        max_results: maxResults,
        include_raw_content: false,
      }),
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!res.ok) return [];
    const data: any = await res.json();
    return (Array.isArray(data?.results) ? data.results : [])
      .filter((r: any) => r?.url && r?.title)
      .map((r: any) => ({
        title: String(r.title).trim(),
        url: String(r.url).trim(),
        domain: extractDomainSafe(r.url),
        author: extractDomainSafe(r.url),
        publicationDate: String(r.published_date || ''),
        provider: 'tavily',
        queryUsed: query,
        snippet: String(r.content || '').slice(0, 600),
        extractedContent: String(r.content || '').slice(0, 3500),
        doi: '',
        verificationStatus: 'verified' as const,
      }));
  } catch {
    clearTimeout(timer);
    return [];
  }
}

async function searchSerper(query: string, maxResults = 5): Promise<RawResearchHit[]> {
  const apiKey = readCleanKey(process.env.SERPER_API_KEY);
  if (!apiKey) return [];
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const res = await fetch('https://google.serper.dev/search', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-API-KEY': apiKey,
      },
      body: JSON.stringify({ q: query, num: maxResults, hl: 'fr' }),
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!res.ok) return [];
    const data: any = await res.json();
    return (Array.isArray(data?.organic) ? data.organic : [])
      .filter((r: any) => r?.link && r?.title)
      .map((r: any) => ({
        title: String(r.title).trim(),
        url: String(r.link).trim(),
        domain: extractDomainSafe(r.link),
        author: extractDomainSafe(r.link),
        publicationDate: String(r.date || ''),
        provider: 'serper',
        queryUsed: query,
        snippet: String(r.snippet || '').slice(0, 600),
        extractedContent: String(r.snippet || ''),
        doi: '',
        verificationStatus: 'verified' as const,
      }));
  } catch {
    clearTimeout(timer);
    return [];
  }
}

async function searchBrave(query: string, maxResults = 5): Promise<RawResearchHit[]> {
  const apiKey = readCleanKey(process.env.BRAVE_SEARCH_API_KEY);
  if (!apiKey) return [];
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const url = `https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(query)}&count=${maxResults}`;
    const res = await fetch(url, {
      headers: {
        Accept: 'application/json',
        'X-Subscription-Token': apiKey,
      },
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!res.ok) return [];
    const data: any = await res.json();
    return (Array.isArray(data?.web?.results) ? data.web.results : [])
      .filter((r: any) => r?.url && r?.title)
      .map((r: any) => ({
        title: String(r.title).trim(),
        url: String(r.url).trim(),
        domain: extractDomainSafe(r.url),
        author: extractDomainSafe(r.url),
        publicationDate: String(r.age || ''),
        provider: 'brave',
        queryUsed: query,
        snippet: String(r.description || '').slice(0, 600),
        extractedContent: String(r.description || ''),
        doi: '',
        verificationStatus: 'verified' as const,
      }));
  } catch {
    clearTimeout(timer);
    return [];
  }
}

async function searchOpenAlex(query: string, maxResults = 4): Promise<RawResearchHit[]> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 9000);
  try {
    const url = `https://api.openalex.org/works?search=${encodeURIComponent(query)}&per-page=${maxResults}&sort=cited_by_count:desc`;
    const res = await fetch(url, {
      headers: { 'User-Agent': 'SimplifyStudioDocumentaire/1.0 (mailto:contact@simplify.app)' },
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!res.ok) return [];
    const data: any = await res.json();
    const results = Array.isArray(data?.results) ? data.results : [];
    return results
      .filter((w: any) => w?.title && (w?.doi || w?.primary_location?.landing_page_url || w?.id))
      .map((w: any) => {
        const authors = Array.isArray(w.authorships)
          ? w.authorships
              .slice(0, 3)
              .map((a: any) => a?.author?.display_name)
              .filter(Boolean)
              .join(', ')
          : '';
        const doiClean = String(w.doi || '').replace(/^https?:\/\/doi\.org\//i, '');
        const landingUrl = String(
          w.primary_location?.landing_page_url || (doiClean ? `https://doi.org/${doiClean}` : w.id)
        );
        const venue = String(w.primary_location?.source?.display_name || 'OpenAlex');
        return {
          title: String(w.title).trim(),
          url: landingUrl,
          domain: extractDomainSafe(landingUrl) || 'openalex.org',
          author: authors || venue,
          publicationDate: w.publication_year ? String(w.publication_year) : '',
          provider: 'openalex',
          queryUsed: query,
          snippet: `Publication académique (${venue}, ${w.publication_year || 's.d.'}) — ${Number(w.cited_by_count || 0)} citations.`,
          extractedContent: `Publication scientifique indexée sur OpenAlex : ${w.title}. Revue/Source : ${venue}. Année : ${w.publication_year || 's.d.'}. Citations : ${Number(w.cited_by_count || 0)}.`,
          doi: doiClean,
          verificationStatus: 'verified' as const,
        };
      });
  } catch {
    clearTimeout(timer);
    return [];
  }
}

async function searchCrossref(query: string, maxResults = 3): Promise<RawResearchHit[]> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 9000);
  try {
    const url = `https://api.crossref.org/works?query=${encodeURIComponent(query)}&rows=${maxResults}`;
    const res = await fetch(url, {
      headers: { 'User-Agent': 'SimplifyStudioDocumentaire/1.0 (mailto:contact@simplify.app)' },
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!res.ok) return [];
    const data: any = await res.json();
    const items = Array.isArray(data?.message?.items) ? data.message.items : [];
    return items
      .filter((it: any) => Array.isArray(it?.title) && it.title[0] && it?.DOI)
      .map((it: any) => {
        const authors = Array.isArray(it.author)
          ? it.author
              .slice(0, 3)
              .map((a: any) => [a.given, a.family].filter(Boolean).join(' '))
              .filter(Boolean)
              .join(', ')
          : '';
        const year =
          it.published?.['date-parts']?.[0]?.[0] ||
          it.created?.['date-parts']?.[0]?.[0] ||
          '';
        const doi = String(it.DOI);
        const urlRef = `https://doi.org/${doi}`;
        const container = Array.isArray(it['container-title']) ? it['container-title'][0] || '' : '';
        return {
          title: String(it.title[0]).trim(),
          url: urlRef,
          domain: 'doi.org',
          author: authors || String(it.publisher || 'Crossref'),
          publicationDate: year ? String(year) : '',
          provider: 'crossref',
          queryUsed: query,
          snippet: container ? `Publié dans ${container} (${year || 's.d.'}). DOI: ${doi}` : `Référence DOI: ${doi}`,
          extractedContent: `Article référencé Crossref : ${it.title[0]}. Éditeur/Revue : ${container || it.publisher || 'N/A'}. DOI : ${doi}.`,
          doi,
          verificationStatus: 'verified' as const,
        };
      });
  } catch {
    clearTimeout(timer);
    return [];
  }
}

async function searchWikipedia(query: string, language = 'fr', maxResults = 3): Promise<RawResearchHit[]> {
  const lang = language === 'en' ? 'en' : 'fr';
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const url = `https://${lang}.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
      query
    )}&srlimit=${maxResults}&format=json&utf8=1`;
    const res = await fetch(url, {
      headers: { 'User-Agent': 'SimplifyStudioDocumentaire/1.0' },
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!res.ok) return [];
    const data: any = await res.json();
    const items = Array.isArray(data?.query?.search) ? data.query.search : [];
    return items.map((it: any) => {
      const pageUrl = `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(
        String(it.title || '').replace(/\s+/g, '_')
      )}`;
      const cleanSnippet = String(it.snippet || '').replace(/<[^>]+>/g, '').trim();
      return {
        title: String(it.title || '').trim(),
        url: pageUrl,
        domain: `${lang}.wikipedia.org`,
        author: 'Contributeurs Wikipédia',
        publicationDate: it.timestamp ? String(it.timestamp).slice(0, 4) : '',
        provider: 'wikipedia',
        queryUsed: query,
        snippet: cleanSnippet,
        extractedContent: cleanSnippet,
        doi: '',
        verificationStatus: 'verified' as const,
      };
    });
  } catch {
    clearTimeout(timer);
    return [];
  }
}

// ---------------------------------------------------------------------------
// Unified Multi-Query Research Pipeline
// ---------------------------------------------------------------------------

export function buildResearchQueries(params: {
  title: string;
  category: string;
  keywords?: string[];
  customQueries?: string[];
}): string[] {
  const queries: string[] = [];
  if (Array.isArray(params.customQueries)) {
    for (const q of params.customQueries) {
      const clean = String(q || '').trim();
      if (clean.length >= 3) queries.push(clean);
    }
  }
  const baseTitle = String(params.title || '').trim();
  if (baseTitle && queries.length === 0) {
    queries.push(baseTitle);
    if (params.category === 'Académique' || params.category === 'Recherche') {
      queries.push(`${baseTitle} étude méthodologie`);
    } else if (params.category === 'Entrepreneuriat' || params.category === 'Finance') {
      queries.push(`${baseTitle} marché tendances chiffres`);
    } else {
      queries.push(`${baseTitle} rapport analyse`);
    }
  }
  if (Array.isArray(params.keywords)) {
    const joined = params.keywords.filter(Boolean).slice(0, 4).join(' ').trim();
    if (joined.length >= 4 && !queries.includes(joined)) {
      queries.push(joined);
    }
  }
  return Array.from(new Set(queries)).slice(0, 4);
}

export async function runExternalWebResearch(params: {
  title: string;
  category: string;
  language?: string;
  customQueries?: string[];
  keywords?: string[];
  maxTotalSources?: number;
  enrichPageContent?: boolean;
}): Promise<{
  sources: Array<Omit<StudioSourceRecord, 'id' | 'projectId' | 'createdAt'>>;
  queriesExecuted: string[];
  providersUsed: string[];
  warnings: string[];
}> {
  const status = getResearchConfigurationStatus();
  const queries = buildResearchQueries(params);
  const warnings: string[] = [];
  const providersUsed = new Set<string>();

  if (!status.generalWebSearchConfigured) {
    warnings.push(
      'Aucune clé de moteur de recherche Web généraliste (TAVILY_API_KEY, SERPER_API_KEY ou BRAVE_SEARCH_API_KEY) n’est configurée. La recherche utilise les sources académiques et encyclopédiques ouvertes vérifiables (OpenAlex, Crossref, Wikipédia).'
    );
  }

  const allHits: RawResearchHit[] = [];

  for (const query of queries) {
    // 1. Always launch free verifiable open academic/reference APIs in parallel
    const openTasks: Array<Promise<RawResearchHit[]>> = [
      searchOpenAlex(query, 4),
      searchCrossref(query, 3),
      searchWikipedia(query, params.language || 'fr', 2),
    ];

    // 2. Paid general web search cascade: Tavily (basic) -> Serper only if < 4 hits -> Brave only if still < 4 hits
    const paidWebHitsPromise = (async (): Promise<RawResearchHit[]> => {
      const collected: RawResearchHit[] = [];
      const seenWebUrls = new Set<string>();
      const pushUnique = (hits: RawResearchHit[]) => {
        for (const h of hits) {
          const norm = h.url.replace(/\/$/, '').toLowerCase();
          if (!norm || seenWebUrls.has(norm)) continue;
          seenWebUrls.add(norm);
          collected.push(h);
        }
      };

      if (status.tavilyConfigured) {
        pushUnique(await searchTavily(query, 4));
      }
      if (collected.length < 4 && status.serperConfigured) {
        pushUnique(await searchSerper(query, 4));
      }
      if (collected.length < 4 && status.braveConfigured) {
        pushUnique(await searchBrave(query, 4));
      }
      return collected;
    })();

    const settled = await Promise.allSettled([paidWebHitsPromise, ...openTasks]);
    for (const s of settled) {
      if (s.status === 'fulfilled' && Array.isArray(s.value)) {
        for (const hit of s.value) {
          providersUsed.add(hit.provider);
          allHits.push(hit);
        }
      }
    }
  }

  // Deduplicate by normalized URL or DOI
  const seen = new Set<string>();
  const uniqueHits: RawResearchHit[] = [];
  const maxSources = Math.min(20, Math.max(4, params.maxTotalSources || 12));

  for (const hit of allHits) {
    const key = hit.doi
      ? `doi:${hit.doi.toLowerCase()}`
      : `url:${hit.url.replace(/\/$/, '').toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    uniqueHits.push(hit);
    if (uniqueHits.length >= maxSources) break;
  }

  // Optionally enrich top web results by reading accessible page text (SSRF-safe)
  const accessedAt = new Date().toISOString();
  const formattedSources: Array<Omit<StudioSourceRecord, 'id' | 'projectId' | 'createdAt'>> = [];

  for (let i = 0; i < uniqueHits.length; i++) {
    const hit = uniqueHits[i];
    let extractedContent = hit.extractedContent || hit.snippet;

    if (
      params.enrichPageContent &&
      i < 4 &&
      hit.provider !== 'openalex' &&
      hit.provider !== 'crossref' &&
      extractedContent.length < 700
    ) {
      const pageText = await fetchAccessiblePageTextSafe(hit.url, 3200);
      if (pageText && pageText.length > extractedContent.length) {
        extractedContent = pageText;
      }
    }

    const formattedCitationsJson = formatAllBibliographyStyles({
      title: hit.title,
      url: hit.url,
      domain: hit.domain,
      author: hit.author,
      publicationDate: hit.publicationDate,
      accessedAt,
      doi: hit.doi,
    });

    formattedSources.push({
      title: hit.title,
      url: hit.url,
      domain: hit.domain,
      author: hit.author,
      publicationDate: hit.publicationDate,
      accessedAt,
      provider: hit.provider,
      queryUsed: hit.queryUsed,
      snippet: hit.snippet,
      extractedContent,
      doi: hit.doi,
      verificationStatus: hit.verificationStatus,
      linkedSectionCodes: [],
      formattedCitationsJson,
    });
  }

  if (formattedSources.length === 0) {
    warnings.push(
      'Aucune source externe n’a pu être récupérée pour ces requêtes (vérifiez la connectivité réseau ou affinez les mots-clés).'
    );
  }

  return {
    sources: formattedSources,
    queriesExecuted: queries,
    providersUsed: Array.from(providersUsed),
    warnings,
  };
}
