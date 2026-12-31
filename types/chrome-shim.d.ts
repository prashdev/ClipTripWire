// The few chrome.* extension APIs the extension uses, declared by hand so the
// project needs no @types package. Only what is called is declared.

declare namespace chrome {
  namespace runtime {
    const id: string;
    function getURL(path: string): string;
    function openOptionsPage(): Promise<void>;
    function sendMessage(message: { kind: string }): Promise<unknown>;
    interface MessageSender {
      tab?: tabs.Tab;
    }
    const onInstalled: { addListener(fn: (details: { reason: string }) => void): void };
    const onStartup: { addListener(fn: () => void): void };
    const onMessage: { addListener(fn: (message: unknown, sender: MessageSender) => void): void };
  }

  namespace dom {
    /** The element's shadow root, open or closed. For content scripts; needs no permission. */
    function openOrClosedShadowRoot(element: HTMLElement): ShadowRoot | null;
  }
  namespace storage {
    interface StorageArea {
      get(keys: string | string[]): Promise<Record<string, unknown>>;
      set(items: Record<string, unknown>): Promise<void>;
    }
    const local: StorageArea;
    const onChanged: {
      addListener(fn: (changes: Record<string, { oldValue?: unknown; newValue?: unknown }>, area: string) => void): void;
    };
  }

  namespace permissions {
    interface Permissions {
      origins?: string[];
      permissions?: string[];
    }
    function request(p: Permissions): Promise<boolean>;
    function contains(p: Permissions): Promise<boolean>;
    function remove(p: Permissions): Promise<boolean>;
    function getAll(): Promise<Permissions>;
  }

  namespace tabs {
    interface Tab {
      id?: number;
      url?: string;
    }
    function query(q: { active?: boolean; currentWindow?: boolean; lastFocusedWindow?: boolean; url?: string }): Promise<Tab[]>;
    function reload(tabId: number): Promise<void>;
  }

  namespace action {
    function setBadgeText(details: { tabId?: number; text: string }): Promise<void>;
    function getBadgeText(details: { tabId?: number }): Promise<string>;
    function setBadgeBackgroundColor(details: { tabId?: number; color: string }): Promise<void>;
    function setTitle(details: { tabId?: number; title: string }): Promise<void>;
  }

  namespace scripting {
    interface RegisteredContentScript {
      id: string;
      matches?: string[];
      js?: string[];
      runAt?: "document_start" | "document_end" | "document_idle";
      allFrames?: boolean;
      matchOriginAsFallback?: boolean;
      world?: "ISOLATED" | "MAIN";
      persistAcrossSessions?: boolean;
    }
    interface InjectionResult {
      result?: unknown;
      frameId: number;
    }
    function registerContentScripts(scripts: RegisteredContentScript[]): Promise<void>;
    function unregisterContentScripts(filter?: { ids?: string[] }): Promise<void>;
    function getRegisteredContentScripts(filter?: { ids?: string[] }): Promise<RegisteredContentScript[]>;
    function executeScript(injection: { target: { tabId: number; allFrames?: boolean }; files: string[] }): Promise<InjectionResult[]>;
    function executeScript<A extends unknown[]>(injection: {
      target: { tabId: number; allFrames?: boolean; frameIds?: number[] };
      func: (...args: A) => unknown;
      args?: A;
    }): Promise<InjectionResult[]>;
  }
}
