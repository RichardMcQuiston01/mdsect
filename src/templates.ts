import type { Doc } from './document.js';

export interface ReadmeTemplateOptions {
  title: string;
  authorName: string;
  authorEmail: string;
  website: string;
  license: string;
  year: number;
  eol: '\n' | '\r\n';
}

/** The standard README skeleton: author block, contents menu, and the fixed sections. */
export function readmeTemplate(o: ReadmeTemplateOptions): Doc {
  return {
    lead: '',
    title: o.title,
    toc: 'Table of Contents',
    backTarget: null,
    backLabel: 'README',
    introBefore: `- Author: [${o.authorName}](mailto:${o.authorEmail})\n- Website: ${o.website}`,
    introAfter: '',
    sections: [
      { heading: 'Overview', body: '' },
      {
        heading: 'Getting Started',
        body: '### Prerequisites\n\n### Installation\n\n### Usage\n\n### Examples',
      },
      { heading: 'License', body: o.license },
      {
        heading: 'Copyright',
        body: `(c)${o.year} ${o.authorName}. All rights reserved.`,
      },
    ],
    eol: o.eol,
  };
}
