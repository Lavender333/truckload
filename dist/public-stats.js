// Legacy compatibility for cached pages: registration counts are administrator-only.
(function () {
  const hide = () => {
    const element = document.getElementById('registeredDriverCount');
    if (element) { element.textContent = ''; element.hidden = true; }
  };
  window.refreshTruckloadRegistrationCount = hide;
  hide();
})();
