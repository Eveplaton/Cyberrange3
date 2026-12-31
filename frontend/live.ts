// SSE carries invalidations only. All data is re-read with current permissions.
export function watchLive(
  event: number,
  match: () => void,
  full: () => void,
  status: (connected: boolean) => void,
) {
  let stream: EventSource | undefined,
    last = 0,
    stale = false;
  let retry: number | undefined;
  const labs = () => window.dispatchEvent(new Event("labs-change"));
  function disconnect() {
    stream?.close();
    stream = undefined;
    status(false);
    last = 0;
    clearTimeout(retry);
  }
  function connect() {
    disconnect();
    if (document.hidden || !window.EventSource) return;
    const source = new EventSource("/api/live?event=" + event);
    stream = source;
    source.onmessage = ({ data }) => {
      if (stream !== source) return;
      last = Date.now();
      status(true);
      if (data === "labs") labs();
      if (data === "summary") full();
      if (data === "match") match();
      if (data === "ready") {
        // Also reconcile changes between the initial GET and the subscription.
        if (stale) {
          full();
          labs();
        } else if (event) match();
        stale = false;
      }
    };
    source.addEventListener("expired", () => {
      if (stream !== source) return;
      disconnect();
      full();
    });
    source.onerror = () => {
      if (stream !== source) return;
      stale = true;
      status(false);
      // EventSource retries network failures, but not a bad HTTP status.
      if (source.readyState === EventSource.CLOSED)
        retry = window.setTimeout(connect, 10000);
    };
  }
  function visible() {
    stale = true;
    if (document.hidden) disconnect();
    else {
      full();
      labs();
      connect();
    }
  }
  const check = window.setInterval(() => {
    if (document.hidden) return;
    if (last && Date.now() - last > 25000) {
      stale = true;
      connect();
    }
  }, 5000);
  document.addEventListener("visibilitychange", visible);
  connect();
  return () => {
    clearInterval(check);
    document.removeEventListener("visibilitychange", visible);
    disconnect();
  };
}
