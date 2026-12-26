// Apply the saved palette before styles paint, including standalone rooms.
try {
  if (localStorage.getItem("cyberrange.theme") === "dark") {
    document.documentElement.dataset.theme = "dark";
    document.querySelector('meta[name="theme-color"]').content = "#000000";
  }
} catch {}
