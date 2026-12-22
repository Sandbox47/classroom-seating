export interface ThirdPartyLicense {
  name: string;
  version: string;
  license: 'MIT' | 'ISC';
  copyright: string;
  note?: string;
  text: string;
}

export const MIT_LICENSE_TEXT = `Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.`;

export const ISC_LICENSE_TEXT = `Permission to use, copy, modify, and/or distribute this software for any purpose with or without fee is hereby granted, provided that the above copyright notice and this permission notice appear in all copies.

THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES WITH REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR ANY SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THIS SOFTWARE.`;

export const SCHEDULUS_LICENSE: ThirdPartyLicense = {
  name: 'Schedulus',
  version: '1.0.0',
  license: 'MIT',
  copyright: 'Copyright (c) 2026 bjoheimer\nCopyright (c) 2026 Sandbox47',
  text: MIT_LICENSE_TEXT,
};

export const THIRD_PARTY_LICENSES: ThirdPartyLicense[] = [
  {
    name: 'react',
    version: '19.3.1',
    license: 'MIT',
    copyright: 'Copyright (c) Meta Platforms, Inc. and affiliates.',
    text: MIT_LICENSE_TEXT,
  },
  {
    name: 'react-dom',
    version: '19.3.1',
    license: 'MIT',
    copyright: 'Copyright (c) Meta Platforms, Inc. and affiliates.',
    text: MIT_LICENSE_TEXT,
  },
  {
    name: 'scheduler',
    version: '0.28.0',
    license: 'MIT',
    copyright: 'Copyright (c) Meta Platforms, Inc. and affiliates.',
    text: MIT_LICENSE_TEXT,
  },
  {
    name: 'tailwindcss',
    version: '4.3.5',
    license: 'MIT',
    copyright: 'Copyright (c) Tailwind Labs, Inc.',
    text: MIT_LICENSE_TEXT,
  },
  {
    name: 'lucide-react',
    version: '0.468.0',
    license: 'ISC',
    copyright:
      'Copyright (c) for portions of Lucide are held by Cole Bemis 2013-2022 as part of Feather (MIT). All other copyright (c) for Lucide are held by Lucide Contributors 2022.',
    text: ISC_LICENSE_TEXT,
  },
  {
    name: 'jspdf',
    version: '2.5.2',
    license: 'MIT',
    copyright:
      'Copyright (c) 2010-2021 James Hall, https://github.com/MrRio/jsPDF & (c) 2015-2021 yWorks GmbH, https://www.yworks.com/',
    text: MIT_LICENSE_TEXT,
  },
  {
    name: 'fflate',
    version: '0.8.4',
    license: 'MIT',
    copyright: 'Copyright (c) 2026 Arjun Barrett',
    text: MIT_LICENSE_TEXT,
  },
  {
    name: '@babel/runtime',
    version: '7.29.17',
    license: 'MIT',
    copyright: 'Copyright (c) 2014-present Sebastian McKenzie and other contributors',
    text: MIT_LICENSE_TEXT,
  },
  {
    name: 'Node.js',
    version: 'Standalone Runtime',
    license: 'MIT',
    copyright: 'Copyright Node.js contributors',
    note: 'Bundled only in the standalone portable desktop executable.',
    text: MIT_LICENSE_TEXT,
  },
];
