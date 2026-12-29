// The style sheets of a page as it got them: their texts, and how long the browser takes to parse them.
import { watchProcessor } from '../capture.mjs';
import { watchSheets } from '../reference.mjs';

/** Runs in the page: the text of every style sheet of its own that is in no file. */
function textsInside() {
  const textOf = (sheet) => Array.from(sheet.cssRules, (rule) => rule.cssText).join('\n');
  const texts = new Set();
  const roots = [document];
  for (const root of roots) {
    for (const { sheet, textContent } of root.querySelectorAll('style')) {
      // script that adds rules one by one leaves the element empty
      if (sheet) texts.add(textContent.trim() ? textContent : textOf(sheet));
    }
    for (const sheet of root.adoptedStyleSheets) {
      // the mark of ours: src/engine/own.ts
      if (!sheet.media.mediaText.includes('okdark')) texts.add(textOf(sheet));
    }
    for (const element of root.querySelectorAll('*')) {
      if (element.shadowRoot) roots.push(element.shadowRoot);
    }
  }
  return [...texts];
}

/**
 * Notes the style sheets of a page from now on. Gives the function that reads their texts, each one once: copies share
 * a mirror. Frames in the page do not count, and closed shadow roots cannot be looked into.
 */
export function watchTexts(page) {
  const sheets = watchSheets(page);
  return async () => {
    // one that was loaded ahead of time comes twice
    const linked = new Map(
      (await sheets()).filter(({ isInFrame }) => !isInFrame).map(({ href, css }) => [href, css]),
    );
    return { linked: [...linked.values()], inline: await page.evaluate(textsInside) };
  };
}

/**
 * Runs in a page, in a timer: only script that the browser starts by itself counts as time of scripts. It keeps the
 * processor busy at first, because one that has slept is up to 5 times slower for a while.
 */
const parseAll = (...texts) =>
  new Promise((resolve) => {
    setTimeout(() => {
      const awake = performance.now() + 30;
      while (performance.now() < awake);
      const start = performance.now();
      for (const text of texts) new CSSStyleSheet().replaceSync(text);
      resolve(performance.now() - start);
    });
  });

/**
 * How long the browser takes to parse these texts on the processor, each in a new constructed sheet. In a blank page
 * and in a world of its own: no script of a page ever sees a text (docs/PITFALLS.md P43).
 */
export async function parseTime(context, texts) {
  const page = await context.newPage();
  try {
    const share = await watchProcessor(context, page);
    const cdp = await context.newCDPSession(page);
    const { frameTree } = await cdp.send('Page.getFrameTree');
    const { executionContextId } = await cdp.send('Page.createIsolatedWorld', {
      frameId: frameTree.frame.id,
      worldName: 'okdark-bench',
    });
    const { result, exceptionDetails } = await cdp.send('Runtime.callFunctionOn', {
      executionContextId,
      functionDeclaration: String(parseAll),
      arguments: texts.map((value) => ({ value })),
      awaitPromise: true,
      returnByValue: true,
    });
    if (exceptionDetails) throw new Error(exceptionDetails.text);
    return result.value * (await share());
  } finally {
    await page.close();
  }
}

export const sizeOf = (texts) => texts.reduce((sum, { length }) => sum + length, 0);

/**
 * The 2 ratios of a page (docs/TESTING.md section 8) from the report of the engine: the text of all mirrors against
 * that of the page's own style sheets, and the time to write them and give them to the browser against the time to
 * parse those (`parsed`).
 */
export const ratiosOf = ({ status, work, share }, texts, parsed) => ({
  text: status.counts.mirrorChars / sizeOf(texts),
  time: (work.drawMs * share) / parsed,
});
