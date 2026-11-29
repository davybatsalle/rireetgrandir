let providers = [];
let articles = [];

const fallbackProfileImage = "https://images.unsplash.com/photo-1551836022-d5d88e9218df?auto=format&fit=crop&w=800&q=80";
const fallbackArticleImage = "https://images.unsplash.com/photo-1502086223501-7ea6ecd79368?auto=format&fit=crop&w=900&q=80";

const instagramTiles = [
  ["https://images.unsplash.com/photo-1502086223501-7ea6ecd79368?auto=format&fit=crop&w=350&q=75", "Moment de jeu au jardin"],
  ["https://images.unsplash.com/photo-1476231682828-37e571bc172f?auto=format&fit=crop&w=350&q=75", "Promenade en nature"],
  ["https://images.unsplash.com/photo-1503454537195-1dcabb73ffb9?auto=format&fit=crop&w=350&q=75", "Temps de jeu"],
  ["https://images.unsplash.com/photo-1519689680058-324335c77eba?auto=format&fit=crop&w=350&q=75", "Doudou et lecture"]
];

const providerGrid = document.querySelector("#provider-grid");
const searchInput = document.querySelector("#directory-search");
const count = document.querySelector("#result-count");
const mapFallback = document.querySelector("#map-fallback");
let map;
let markers = [];
let currentFilter = "";
let activeArticleCategory = "Tous";
let userMarker;
let backendClient = null;
let backendConfigured = false;

function escapeHtml(value = "") {
  return String(value).replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[character]);
}

function safeHttpsUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" ? url.href : "";
  } catch {
    return "";
  }
}

function showBackendError(error) {
  console.error("Erreur de chargement des contenus Rire et Grandir :", error);
  const status = document.querySelector("#backend-status");
  status.textContent = "Les contenus ne peuvent pas être chargés pour le moment. Réessayez plus tard ou contactez l'association.";
  status.hidden = false;
}

try {
  backendClient = window.createRireSupabaseClient();
  backendConfigured = Boolean(backendClient);
  if (backendConfigured) {
    document.querySelector("#demo-profile-notice").hidden = true;
  }
} catch (error) {
  showBackendError(error);
}

function renderProviders() {
  const query = searchInput.value.trim().toLocaleLowerCase("fr");
  let matches = providers.filter((person) => {
    const text = [person.name, person.city, person.area, person.bio, ...person.tags].join(" ").toLocaleLowerCase("fr");
    return text.includes(query) && (!currentFilter || person.distance !== undefined);
  });
  if (document.querySelector("#sort-select").value === "city") matches = matches.sort((a, b) => a.city.localeCompare(b.city, "fr"));
  else matches = matches.sort((a, b) => a.name.localeCompare(b.name, "fr"));
  count.textContent = `${matches.length} professionnelle${matches.length === 1 ? "" : "s"}${currentFilter ? " à proximité" : ""}`;
  if (!matches.length) {
    const emptyMessage = providers.length === 0
      ? backendConfigured
        ? "Aucun profil n'a encore été validé par l'association."
        : "Les profils apparaîtront ici lorsque le site sera relié à sa base de données."
      : "Aucun profil ne correspond à cette recherche. Essayez un autre nom ou une autre ville.";
    providerGrid.innerHTML = `<div class="no-results">${emptyMessage}</div>`;
  } else {
    providerGrid.innerHTML = matches.map((person) => {
      const photo = safeHttpsUrl(person.image) || fallbackProfileImage;
      const social = safeHttpsUrl(person.social);
      const tags = Array.isArray(person.tags) ? person.tags : [];
      return `
        <article class="provider-card">
          <div class="provider-photo"><img src="${escapeHtml(photo)}" alt="${escapeHtml(person.alt)}" loading="lazy">${person.isDemo ? '<span class="demo-label">EXEMPLE</span>' : ""}<span class="availability">${escapeHtml(person.capacity || "Me contacter")}</span></div>
          <div class="provider-info">
            <div class="provider-title-row"><h3>${escapeHtml(person.name)}</h3><span>${person.distance !== undefined ? `${person.distance.toFixed(1)} km · ` : ""}${escapeHtml(person.city)}</span></div>
            <p>${escapeHtml(person.area)} · Assistante maternelle</p>
            <div class="provider-tags">${tags.map((tag) => `<span>${escapeHtml(tag)}</span>`).join("")}</div>
            <div class="provider-bottom"><button type="button" data-profile="${escapeHtml(person.id)}">Voir le profil <span>↗</span></button>${social ? `<a class="provider-social" href="${escapeHtml(social)}" target="_blank" rel="noopener noreferrer" aria-label="Réseaux sociaux de ${escapeHtml(person.name)}">◎ Réseaux</a>` : ""}</div>
          </div>
        </article>`;
    }).join("");
  }
  updateMarkers(matches);
}

function updateMarkers(visibleProviders = providers) {
  if (!map) return;
  markers.forEach((marker) => map.removeLayer(marker));
  markers = visibleProviders.filter((person) => Number.isFinite(person.lat) && Number.isFinite(person.lng)).map((person) => {
    const marker = L.marker([person.lat, person.lng], {
      icon: L.divIcon({ className: "custom-map-marker", html: '<span style="display:block;width:16px;height:16px;background:#c68565;border:3px solid white;border-radius:50%;box-shadow:0 2px 8px #263a3260"></span>', iconSize: [16, 16], iconAnchor: [8, 8] })
    }).addTo(map);
    marker.bindPopup(`<strong>${escapeHtml(person.name)}</strong><br>${escapeHtml(person.city)}<br><a href="#annuaire" data-map-profile="${escapeHtml(person.id)}">Voir son profil</a>`);
    return marker;
  });
  if (!currentFilter && markers.length) {
    const bounds = L.latLngBounds(markers.map((marker) => marker.getLatLng()));
    map.fitBounds(bounds.pad(.35), { maxZoom: 12 });
  }
}

function initMap() {
  if (!window.L) {
    mapFallback.classList.add("visible");
    return;
  }
  map = L.map("map", { scrollWheelZoom: false }).setView([43.4432, 6.6377], 11);
  L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 19,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
  }).addTo(map);
  updateMarkers();
}

function distanceKm(lat1, lon1, lat2, lon2) {
  const radians = (degrees) => degrees * Math.PI / 180;
  const dLat = radians(lat2 - lat1);
  const dLon = radians(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(radians(lat1)) * Math.cos(radians(lat2)) * Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function locateUser() {
  if (!navigator.geolocation) {
    window.alert("La géolocalisation n'est pas prise en charge par votre navigateur.");
    return;
  }
  navigator.geolocation.getCurrentPosition((position) => {
    const { latitude, longitude } = position.coords;
    providers.forEach((person) => { person.distance = distanceKm(latitude, longitude, person.lat, person.lng); });
    providers.sort((a, b) => a.distance - b.distance);
    currentFilter = "nearby";
    if (map) {
      if (userMarker) map.removeLayer(userMarker);
      userMarker = L.circleMarker([latitude, longitude], { radius: 8, color: "#fff", weight: 3, fillColor: "#588cc0", fillOpacity: 1 }).addTo(map).bindPopup("Votre position");
      map.setView([latitude, longitude], 11);
    }
    renderProviders();
    document.querySelector("#annuaire").scrollIntoView({ behavior: "smooth" });
  }, (error) => {
    const messages = {
      1: "Autorisez l'accès à votre position pour rechercher les profils à proximité.",
      2: "Votre position est momentanément indisponible. Réessayez dans un instant.",
      3: "La recherche de votre position a expiré. Réessayez."
    };
    window.alert(messages[error.code] || "Impossible d'obtenir votre position.");
  }, { enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 });
}

function renderArticles(category = "Tous") {
  const filtered = category === "Tous" ? articles : articles.filter((article) => article.category === category);
  const articleGrid = document.querySelector("#article-grid");
  if (!filtered.length) {
    const emptyMessage = backendConfigured
      ? "Aucun article publié dans cette rubrique pour le moment."
      : "Les articles publiés apparaîtront ici lorsque le site sera relié à sa base de données.";
    articleGrid.innerHTML = `<div class="no-results">${emptyMessage}</div>`;
    return;
  }
  articleGrid.innerHTML = filtered.map((article) => {
    const image = safeHttpsUrl(article.image) || fallbackArticleImage;
    return `
      <article class="article-card">
        <div class="article-image"><img src="${escapeHtml(image)}" alt="${escapeHtml(article.alt)}" loading="lazy"></div>
        <div class="article-content">
          <div class="article-meta">${escapeHtml(article.category)} · ${escapeHtml(article.date)}</div>
          <h3>${escapeHtml(article.title)}</h3><p>${escapeHtml(article.excerpt)}</p>
          <button type="button" data-article="${escapeHtml(article.id || articles.indexOf(article))}">Lire l'article <span>↗</span></button>
        </div>
      </article>`;
  }).join("");
}

function showProfile(id) {
  const person = providers.find((item) => item.id === id);
  if (!person) return;
  const phone = String(person.phone || "").replace(/[^\d+]/g, "");
  const email = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(person.email || "") ? person.email : "";
  const social = safeHttpsUrl(person.social);
  const tags = Array.isArray(person.tags) ? person.tags : [];
  const contactLinks = [
    phone ? `<a href="tel:${escapeHtml(phone)}">Appeler</a>` : "",
    email ? `<a href="mailto:${escapeHtml(email)}">Écrire</a>` : "",
    social ? `<a href="${escapeHtml(social)}" target="_blank" rel="noopener noreferrer">Réseaux sociaux ↗</a>` : ""
  ].filter(Boolean).join(" · ");
  document.querySelector("#dialog-content").innerHTML = `
    <img class="dialog-photo" src="${escapeHtml(safeHttpsUrl(person.image) || fallbackProfileImage)}" alt="${escapeHtml(person.alt)}">
    <div class="dialog-body"><span class="dialog-subtitle">Assistante maternelle · ${escapeHtml(person.city)}</span>
      <h2 id="dialog-name">${escapeHtml(person.name)}</h2><p>${escapeHtml(person.bio)}</p>
      <p>Accueil proposé autour de ${escapeHtml(person.area)}. ${tags.map(escapeHtml).join(" · ")}.</p>
      <div class="dialog-details"><span>${escapeHtml(person.capacity || "Me contacter")}</span><span>${contactLinks}</span></div>
    </div>`;
  document.querySelector("#profile-dialog").showModal();
}

async function loadPublishedContent() {
  if (!backendClient) return;
  try {
    const [profileResult, demoProfileResult, articleResult] = await Promise.all([
      backendClient.from("profiles")
        .select("id,display_name,city,neighborhood,bio,latitude,longitude,photo_url,social_url,public_phone,public_email,tags,availability")
        .eq("is_published", true)
        .order("display_name"),
      backendClient.from("demo_profiles")
        .select("id,display_name,city,neighborhood,bio,latitude,longitude,photo_url,social_url,tags,availability")
        .order("display_name"),
      backendClient.from("articles")
        .select("id,title,category,excerpt,content,cover_url,created_at")
        .eq("status", "published")
        .order("created_at", { ascending: false })
    ]);
    if (profileResult.error) throw profileResult.error;
    if (demoProfileResult.error) throw demoProfileResult.error;
    if (articleResult.error) throw articleResult.error;

    const liveProfiles = profileResult.data.map((profile) => ({
      id: profile.id,
      name: profile.display_name,
      city: profile.city,
      area: profile.neighborhood,
      bio: profile.bio,
      lat: profile.latitude,
      lng: profile.longitude,
      image: profile.photo_url,
      alt: `Photo de ${profile.display_name}`,
      social: profile.social_url,
      phone: profile.public_phone,
      email: profile.public_email,
      tags: profile.tags || [],
      capacity: profile.availability
    }));
    const demoProfiles = demoProfileResult.data.map((profile) => ({
      id: profile.id,
      name: profile.display_name,
      city: profile.city,
      area: profile.neighborhood,
      bio: profile.bio,
      lat: profile.latitude,
      lng: profile.longitude,
      image: profile.photo_url,
      alt: `Photo de ${profile.display_name}`,
      social: profile.social_url,
      tags: profile.tags || [],
      capacity: profile.availability,
      isDemo: true
    }));
    providers = [...liveProfiles, ...demoProfiles];
    document.querySelector("#demo-profile-notice").hidden = demoProfiles.length === 0;
    articles = articleResult.data.map((article) => ({
      id: article.id,
      title: article.title,
      category: article.category,
      excerpt: article.excerpt,
      content: article.content,
      image: article.cover_url,
      alt: `Illustration de l'article : ${article.title}`,
      date: new Date(article.created_at).toLocaleDateString("fr-FR", { month: "long", year: "numeric" })
    }));
    renderProviders();
    renderArticles(activeArticleCategory);
  } catch (error) {
    providers = [];
    articles = [];
    renderProviders();
    renderArticles(activeArticleCategory);
    showBackendError(error);
  }
}

function activateTab(tab, shouldScroll = true) {
  const panelId = tab.getAttribute("aria-controls");
  document.querySelectorAll('[role="tab"]').forEach((item) => {
    const selected = item === tab;
    item.setAttribute("aria-selected", String(selected));
    item.tabIndex = selected ? 0 : -1;
  });
  document.querySelectorAll(".tab-panel").forEach((panel) => {
    panel.hidden = panel.id !== panelId;
  });

  if (tab.dataset.tab === "annuaire") {
    if (!map) initMap();
    else requestAnimationFrame(() => map.invalidateSize());
  }
  if (shouldScroll) document.querySelector(`#${panelId}`).scrollIntoView({ behavior: "smooth", block: "start" });
}

searchInput.addEventListener("input", () => { currentFilter = ""; providers.forEach((person) => { delete person.distance; }); renderProviders(); });
document.querySelector("#sort-select").addEventListener("change", renderProviders);
document.querySelector("#nearby-button").addEventListener("click", locateUser);
document.querySelector("#map-locate-button").addEventListener("click", locateUser);
document.querySelector("#provider-grid").addEventListener("click", (event) => {
  const button = event.target.closest("[data-profile]");
  if (button) showProfile(button.dataset.profile);
});
document.querySelector("#map").addEventListener("click", (event) => {
  const link = event.target.closest("[data-map-profile]");
  if (link) {
    event.preventDefault();
    showProfile(link.dataset.mapProfile);
  }
});
document.querySelector("#article-grid").addEventListener("click", (event) => {
  const button = event.target.closest("[data-article]");
  if (!button) return;
  const article = articles[Number(button.dataset.article)];
  const selectedArticle = articles.find((item) => String(item.id) === button.dataset.article) || article;
  if (!selectedArticle) return;
  const dialog = document.querySelector("#profile-dialog");
  const body = selectedArticle.content || selectedArticle.excerpt;
  document.querySelector("#dialog-content").innerHTML = `<img class="dialog-photo" src="${escapeHtml(safeHttpsUrl(selectedArticle.image) || fallbackArticleImage)}" alt="${escapeHtml(selectedArticle.alt)}"><div class="dialog-body"><span class="dialog-subtitle">${escapeHtml(selectedArticle.category)}</span><h2 id="dialog-name">${escapeHtml(selectedArticle.title)}</h2><p class="article-body">${escapeHtml(body)}</p></div>`;
  dialog.showModal();
});
document.querySelector(".dialog-close").addEventListener("click", () => document.querySelector("#profile-dialog").close());
document.querySelector("#profile-dialog").addEventListener("click", (event) => {
  if (event.target === event.currentTarget) event.currentTarget.close();
});
document.querySelectorAll(".filter-chip").forEach((chip) => chip.addEventListener("click", () => {
  document.querySelector(".filter-chip.active").classList.remove("active");
  chip.classList.add("active");
  activeArticleCategory = chip.dataset.category;
  renderArticles(activeArticleCategory);
}));
document.querySelectorAll('[role="tab"]').forEach((tab, index, tabs) => {
  tab.addEventListener("click", () => activateTab(tab));
  tab.addEventListener("keydown", (event) => {
    let nextIndex;
    if (event.key === "ArrowRight") nextIndex = (index + 1) % tabs.length;
    else if (event.key === "ArrowLeft") nextIndex = (index - 1 + tabs.length) % tabs.length;
    else if (event.key === "Home") nextIndex = 0;
    else if (event.key === "End") nextIndex = tabs.length - 1;
    else return;
    event.preventDefault();
    tabs[nextIndex].focus();
    activateTab(tabs[nextIndex], false);
  });
});
document.querySelectorAll("[data-open-tab]").forEach((button) => button.addEventListener("click", () => {
  const tab = document.querySelector(`[role="tab"][data-tab="${button.dataset.openTab}"]`);
  if (tab) activateTab(tab);
}));
document.querySelector(".menu-toggle").addEventListener("click", (event) => {
  const toggle = event.currentTarget;
  const isOpen = toggle.getAttribute("aria-expanded") === "true";
  toggle.setAttribute("aria-expanded", String(!isOpen));
  toggle.setAttribute("aria-label", isOpen ? "Ouvrir le menu" : "Fermer le menu");
  document.querySelector(".main-nav").classList.toggle("open", !isOpen);
});
document.querySelectorAll(".main-nav a, .main-nav [role=tab]").forEach((link) => link.addEventListener("click", () => {
  document.querySelector(".main-nav").classList.remove("open");
  const toggle = document.querySelector(".menu-toggle");
  toggle.setAttribute("aria-expanded", "false");
  toggle.setAttribute("aria-label", "Ouvrir le menu");
}));

document.querySelector("#instagram-grid").innerHTML = instagramTiles.map(([src, alt]) => `<a class="insta-tile" href="https://www.instagram.com/" target="_blank" rel="noopener noreferrer" aria-label="${alt} sur Instagram"><img src="${src}" alt="${alt}" loading="lazy"></a>`).join("");
document.querySelector("#year").textContent = new Date().getFullYear();
renderProviders();
renderArticles();
loadPublishedContent();
