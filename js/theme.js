// Neurelle's own four colour themes, put on <html> before anything paints.
(() => {
  const T = [["night", "☾", "Chihuly night"], ["day", "☀", "Chihuly day"], ["dusk", "◐", "Calm dark"], ["paper", "◑", "Calm light"]], root = document.documentElement;
  let i = 0; try { i = Math.max(0, T.findIndex(t => t[0] === localStorage.getItem("neurelle-demo-theme"))); } catch {}
  const apply = () => { root.dataset.theme = T[i][0]; const b = document.getElementById("theme"); if (b) { b.textContent = T[i][1]; b.title = `Colour theme: ${T[i][2]} (click to change)`; b.setAttribute("aria-label", b.title); } };
  apply();
  addEventListener("DOMContentLoaded", () => { apply(); document.getElementById("theme").addEventListener("click", () => { i = (i + 1) % T.length; try { localStorage.setItem("neurelle-demo-theme", T[i][0]); } catch {} root.classList.add("still"); apply(); void root.offsetWidth; setTimeout(() => root.classList.remove("still"), 50); }); });
})();
