for (const button of document.querySelectorAll(".copy-code-button")) {
  const label = button.textContent;
  let reset;
  button.addEventListener("click", async () => {
    clearTimeout(reset);
    try {
      const code = button.previousElementSibling.querySelector("code");
      await navigator.clipboard.writeText(code.textContent);
      button.textContent = "Скопировано";
    } catch {
      button.textContent = "Не удалось скопировать";
    }
    reset = setTimeout(() => { button.textContent = label; }, 2000);
  });
}
