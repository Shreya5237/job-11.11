import { ExtensionBackendClient } from '../services/ExtensionBackendClient';
import type { ExtensionMessage, ExtractedLinkedInJob } from '../types/messages';

const client = new ExtensionBackendClient();

chrome.runtime.onInstalled.addListener(() => {
  console.info('[Sambo Extension] Manifest V3 service worker initialized.');
});

async function sendMessageWithAutoInject<T>(tabId: number, payload: unknown): Promise<T> {
  try {
    return await chrome.tabs.sendMessage(tabId, payload);
  } catch {
    await chrome.scripting.executeScript({
      target: { tabId },
      files: ['content.js'],
    });
    return await chrome.tabs.sendMessage(tabId, payload);
  }
}

chrome.runtime.onMessage.addListener((message: ExtensionMessage, _sender, sendResponse) => {
  (async () => {
    try {
      switch (message.type) {
        case 'GET_STATE': {
          sendResponse(await client.getState());
          break;
        }
        case 'CONNECT_ACCOUNT': {
          const next = await client.connectWithToken(message.token, message.webAppUrl);
          sendResponse({ ok: true, state: next });
          break;
        }
        case 'DISCONNECT_ACCOUNT': {
          const next = await client.disconnect();
          sendResponse(next);
          break;
        }
        case 'SET_SAMBO_STATUS': {
          const next = await client.saveState({ samboStatus: message.status });
          sendResponse(next);
          break;
        }
        case 'CHECK_LINKEDIN_SESSION': {
          const current = await client.getState();
          if (current.connected) {
            const next = await client.saveState({
              connectionStatus: message.available ? 'LinkedIn Session Available' : 'Needs Attention',
            });
            sendResponse(next);
          } else {
            sendResponse(current);
          }
          break;
        }
        case 'START_JOB_DISCOVERY': {
          const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
          const activeTab = tabs[0];
          const tabUrl = activeTab?.url ?? '';
          const supported =
            tabUrl.includes('linkedin.com/jobs') ||
            tabUrl.includes('naukri.com') ||
            tabUrl.includes('indeed.com') ||
            tabUrl.startsWith('https://');
          if (!activeTab?.id || !supported) {
            sendResponse({
              ok: false,
              error: 'Open a LinkedIn, Naukri, Indeed, or company career page in your active Chrome tab first.',
            });
            return;
          }

          const contentRes = await sendMessageWithAutoInject<{
            ok: boolean;
            jobs?: ExtractedLinkedInJob[];
            error?: string;
          }>(activeTab.id, { type: 'EXTRACT_VISIBLE_JOB' });

          if (!contentRes?.ok || !contentRes.jobs?.length) {
            sendResponse({
              ok: false,
              error: contentRes?.error || 'No readable LinkedIn job details found on the active tab.',
            });
            return;
          }

          const synced = await client.syncDiscoveredJobs(contentRes.jobs, true);
          sendResponse({ ok: true, state: synced.state, evaluated: synced.evaluated });
          break;
        }
        case 'FILL_EASY_APPLY_FORM': {
          const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
          const activeTab = tabs[0];
          if (!activeTab?.id || !activeTab.url?.startsWith('http')) {
            sendResponse({
              ok: false,
              error: 'Open your job application form in the active tab first.',
            });
            return;
          }
          const profile = await client.getProfileForFormFill();
          if (!profile) {
            sendResponse({
              ok: false,
              error: 'Could not load your jobs$11:11 profile. Verify your extension token.',
            });
            return;
          }
          const res = await sendMessageWithAutoInject<{ ok: boolean; message?: string }>(
            activeTab.id,
            { type: 'FILL_EASY_APPLY_FIELDS', profile },
          );
          sendResponse(res);
          break;
        }
        case 'CONFIRM_RECORD_APPLICATION': {
          const updated = await client.recordConfirmedApplication(message.discoveredJobId);
          sendResponse({ ok: true, state: updated });
          break;
        }
        case 'LINKEDIN_JOB_EXTRACTED': {
          const synced = await client.syncDiscoveredJobs([message.job], true);
          sendResponse({ ok: true, state: synced.state });
          break;
        }
      }
    } catch (err) {
      sendResponse({
        ok: false,
        error: err instanceof Error ? err.message : 'Extension operation failed.',
      });
    }
  })();

  return true;
});
