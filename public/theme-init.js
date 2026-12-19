(function () {
  try {
    var p = localStorage.getItem("crm_theme");
    var d =
      p === "dark" ||
      (p !== "light" &&
        window.matchMedia("(prefers-color-scheme: dark)").matches);
    if (d) document.documentElement.classList.add("dark");
    document.documentElement.style.colorScheme = d ? "dark" : "light";
    var m = document.querySelector("meta[name=theme-color]");
    if (m) m.setAttribute("content", d ? "#161513" : "#FBF9F6");
  } catch (_e) {
    // Sin acceso a localStorage en modo privado estricto
  }
})();
