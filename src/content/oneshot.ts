import { createRedactor, describeCounts } from '../core/redact';
import { loadRestoreMap, loadSettings, saveRestoreMap } from '../core/storage';
import { activeEditable, insertText } from './editable';
import { showToast } from './toast';

/**
 * Injected on demand from the right-click menu ("Hide personal data in selection")
 * on any page. It runs once and exits.
 */
(async () => {
  const text = window.getSelection()?.toString() ?? '';
  if (!text.trim()) {
    showToast({ message: 'Select some text first' });
    return;
  }

  const [settings, seed] = await Promise.all([loadSettings(), loadRestoreMap()]);
  const redactor = createRedactor({ categories: settings.categories, customTerms: settings.customTerms }, seed);
  const out = redactor.redact(text);
  if (out.spans.length === 0) {
    showToast({ message: 'No personal data found in the selection' });
    return;
  }

  const summary = describeCounts(redactor.counts);
  const editable = activeEditable();
  if (editable && insertText(editable, out.text)) {
    await saveRestoreMap(redactor.map);
    showToast({ message: `Hid ${summary}` });
    return;
  }

  // Page text we cannot change: offer the cleaned version to copy instead.
  await saveRestoreMap(redactor.map);
  showToast({
    message: `Found ${summary}`,
    detail: 'This text is part of the page, so copy the cleaned version instead.',
    actions: [
      {
        label: 'Copy cleaned text',
        onClick: () => {
          void navigator.clipboard.writeText(out.text).then(
            () => showToast({ message: 'Copied the cleaned text' }),
            () => showToast({ message: 'Could not copy', detail: 'Use the PII Scrub page instead.' })
          );
        }
      }
    ]
  });
})();
