const loginView = document.querySelector("#login-view");
const dashboardView = document.querySelector("#dashboard-view");
const loginForm = document.querySelector("#login-form");
const passwordRecovery = document.querySelector("#password-recovery");
const passwordForm = document.querySelector("#password-form");
const profileForm = document.querySelector("#profile-form");
const articleForm = document.querySelector("#article-form");
const messageBox = document.querySelector("#member-message");
const configWarning = document.querySelector("#configuration-warning");
let memberClient = null;
let activeUser = null;
let ownArticles = [];
let administrator = false;

function showMessage(message, type = "success") {
  messageBox.textContent = message;
  messageBox.classList.toggle("error", type === "error");
  messageBox.hidden = !message;
}

function escapeHtml(value = "") {
  return String(value).replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[character]);
}

function requireHttps(value, label) {
  if (!value) return "";
  const url = new URL(value);
  if (url.protocol !== "https:") throw new Error(`${label} doit commencer par https://.`);
  return url.href;
}

function setAuthenticatedView(user) {
  activeUser = user;
  const signedIn = Boolean(user);
  loginView.hidden = signedIn;
  dashboardView.hidden = !signedIn;
  passwordRecovery.hidden = true;
  document.querySelector("#signed-in-email").textContent = user ? user.email : "";
  if (!signedIn) {
    administrator = false;
    document.querySelector("#admin-tools").hidden = true;
    showMessage("");
  }
}

function setFormValues(form, values) {
  Object.entries(values).forEach(([name, value]) => {
    const field = form.elements.namedItem(name);
    if (field) field.value = value ?? "";
  });
}

function renderOwnArticles() {
  const container = document.querySelector("#member-articles");
  if (!ownArticles.length) {
    container.innerHTML = '<p class="empty-member-list">Vous n’avez pas encore créé d’article.</p>';
    return;
  }
  const labels = { draft: "Brouillon", pending: "En attente", published: "Publié" };
  container.innerHTML = ownArticles.map((article) => `
    <article class="member-article-item">
      <div><h3>${escapeHtml(article.title)}</h3><p>${escapeHtml(labels[article.status] || article.status)} · ${escapeHtml(article.category)}</p></div>
      <div class="article-item-actions">
        <button type="button" data-edit-article="${escapeHtml(article.id)}">Modifier</button>
        ${article.status === "draft" ? `<button type="button" data-submit-article="${escapeHtml(article.id)}">Soumettre</button>` : ""}
        ${article.status !== "published" ? `<button type="button" data-delete-article="${escapeHtml(article.id)}">Supprimer</button>` : ""}
      </div>
    </article>`).join("");
}

function renderPendingItems(profiles, articles) {
  const profileContainer = document.querySelector("#pending-profiles");
  const articleContainer = document.querySelector("#pending-articles");
  profileContainer.innerHTML = profiles.length ? profiles.map((profile) => `
    <div class="pending-item"><span>${escapeHtml(profile.display_name || "Profil sans nom")} · ${escapeHtml(profile.city || "Ville à préciser")}</span>
      <div class="admin-review-actions"><button type="button" data-publish-profile="${escapeHtml(profile.id)}">Publier le profil</button></div>
    </div>`).join("") : '<p class="empty-member-list">Aucun profil en attente.</p>';
  articleContainer.innerHTML = articles.length ? articles.map((article) => `
    <div class="pending-item"><span>${escapeHtml(article.title)} · ${escapeHtml(article.category)}</span>
      <div class="admin-review-actions"><button type="button" data-review-article="${escapeHtml(article.id)}" data-status="published">Publier</button><button type="button" data-review-article="${escapeHtml(article.id)}" data-status="draft">Renvoyer en brouillon</button></div>
    </div>`).join("") : '<p class="empty-member-list">Aucun article à relire.</p>';
}

async function loadAdminItems() {
  const [profilesResult, articlesResult] = await Promise.all([
    memberClient.from("profiles").select("id,display_name,city").eq("is_published", false).order("created_at"),
    memberClient.from("articles").select("id,title,category").eq("status", "pending").order("updated_at")
  ]);
  if (profilesResult.error) throw profilesResult.error;
  if (articlesResult.error) throw articlesResult.error;
  renderPendingItems(profilesResult.data, articlesResult.data);
}

async function loadDashboard(user) {
  setAuthenticatedView(user);
  showMessage("Chargement de votre espace…");
  const [profileResult, articleResult, roleResult] = await Promise.all([
    memberClient.from("profiles").select("*").eq("id", user.id).maybeSingle(),
    memberClient.from("articles").select("*").eq("author_id", user.id).order("updated_at", { ascending: false }),
    memberClient.from("user_roles").select("role").eq("user_id", user.id).maybeSingle()
  ]);
  if (profileResult.error) throw profileResult.error;
  if (articleResult.error) throw articleResult.error;
  if (roleResult.error) throw roleResult.error;
  if (!profileResult.data) throw new Error("Votre fiche membre n'a pas été créée. Contactez l'administratrice.");

  const profile = profileResult.data;
  setFormValues(profileForm, {
    display_name: profile.display_name,
    city: profile.city,
    neighborhood: profile.neighborhood,
    bio: profile.bio,
    latitude: profile.latitude,
    longitude: profile.longitude,
    photo_url: profile.photo_url,
    social_url: profile.social_url,
    public_phone: profile.public_phone,
    public_email: profile.public_email,
    tags: (profile.tags || []).join(", "),
    availability: profile.availability
  });
  const profileStatus = document.querySelector("#profile-status");
  profileStatus.textContent = profile.is_published ? "Publié" : "En attente de validation";
  profileStatus.classList.toggle("published", profile.is_published);
  profileStatus.classList.toggle("pending", !profile.is_published);

  ownArticles = articleResult.data;
  renderOwnArticles();
  administrator = roleResult.data?.role === "admin";
  document.querySelector("#admin-tools").hidden = !administrator;
  if (administrator) await loadAdminItems();
  showMessage("");
}

async function signIn(event) {
  event.preventDefault();
  showMessage("");
  const formData = new FormData(loginForm);
  const { data, error } = await memberClient.auth.signInWithPassword({
    email: String(formData.get("email")).trim(),
    password: String(formData.get("password"))
  });
  if (error) {
    showMessage(error.message, "error");
    return;
  }
  try {
    await loadDashboard(data.user);
  } catch (loadError) {
    showMessage(loadError.message || "Impossible de charger votre espace.", "error");
  }
}

async function saveProfile(event) {
  event.preventDefault();
  showMessage("");
  try {
    const formData = new FormData(profileForm);
    const latitude = String(formData.get("latitude") || "").trim();
    const longitude = String(formData.get("longitude") || "").trim();
    const profile = {
      display_name: String(formData.get("display_name")).trim(),
      city: String(formData.get("city")).trim(),
      neighborhood: String(formData.get("neighborhood")).trim(),
      bio: String(formData.get("bio")).trim(),
      latitude: latitude ? Number(latitude) : null,
      longitude: longitude ? Number(longitude) : null,
      photo_url: requireHttps(String(formData.get("photo_url")).trim(), "L’URL de la photo"),
      social_url: requireHttps(String(formData.get("social_url")).trim(), "Le lien social"),
      public_phone: String(formData.get("public_phone")).trim(),
      public_email: String(formData.get("public_email")).trim(),
      tags: String(formData.get("tags")).split(",").map((tag) => tag.trim()).filter(Boolean),
      availability: String(formData.get("availability")).trim()
    };
    if (!profile.display_name || !profile.city) throw new Error("Le nom affiché et la ville sont obligatoires.");
    if ((latitude && !Number.isFinite(profile.latitude)) || (longitude && !Number.isFinite(profile.longitude))) {
      throw new Error("Les coordonnées doivent être des nombres valides.");
    }
    if (Boolean(latitude) !== Boolean(longitude)) throw new Error("Renseignez les deux coordonnées ou laissez-les vides.");

    const { error } = await memberClient.from("profiles").update(profile).eq("id", activeUser.id);
    if (error) throw error;
    await loadDashboard(activeUser);
    showMessage("Profil enregistré. Toute modification d’un profil publié reste soumise à validation.");
  } catch (error) {
    showMessage(error.message || "Impossible d'enregistrer le profil.", "error");
  }
}

async function saveArticle(event) {
  event.preventDefault();
  showMessage("");
  try {
    const formData = new FormData(articleForm);
    const articleId = String(formData.get("id") || "");
    const article = {
      title: String(formData.get("title")).trim(),
      category: String(formData.get("category")),
      excerpt: String(formData.get("excerpt")).trim(),
      cover_url: requireHttps(String(formData.get("cover_url")).trim(), "L’URL de couverture"),
      content: String(formData.get("content")).trim()
    };
    if (!article.title || !article.content) throw new Error("Le titre et le contenu de l'article sont obligatoires.");

    const result = articleId
      ? await memberClient.from("articles").update(article).eq("id", articleId).eq("author_id", activeUser.id).select().single()
      : await memberClient.from("articles").insert({ ...article, author_id: activeUser.id }).select().single();
    if (result.error) throw result.error;
    if (event.submitter?.dataset.action === "submit" && result.data.status === "draft") {
      const { error } = await memberClient.rpc("submit_article", { target_article_id: result.data.id });
      if (error) throw error;
    }

    articleForm.reset();
    document.querySelector("#cancel-edit").hidden = true;
    await loadDashboard(activeUser);
    showMessage(result.data.status === "published"
      ? "Article enregistré."
      : result.data.status === "pending"
        ? "Article enregistré et en attente de validation."
        : "Brouillon enregistré.");
  } catch (error) {
    showMessage(error.message || "Impossible d'enregistrer l'article.", "error");
  }
}

async function handleArticleAction(event) {
  const editButton = event.target.closest("[data-edit-article]");
  const submitButton = event.target.closest("[data-submit-article]");
  const deleteButton = event.target.closest("[data-delete-article]");
  if (!editButton && !submitButton && !deleteButton) return;
  showMessage("");

  try {
    if (editButton) {
      const article = ownArticles.find((item) => item.id === editButton.dataset.editArticle);
      if (!article) throw new Error("Cet article n'est plus disponible.");
      setFormValues(articleForm, article);
      document.querySelector("#cancel-edit").hidden = false;
      articleForm.scrollIntoView({ behavior: "smooth", block: "start" });
      return;
    }
    if (deleteButton) {
      if (!window.confirm("Supprimer définitivement ce brouillon ?")) return;
      const { error } = await memberClient.from("articles").delete().eq("id", deleteButton.dataset.deleteArticle);
      if (error) throw error;
      showMessage("Brouillon supprimé.");
    } else {
      const { error } = await memberClient.rpc("submit_article", { target_article_id: submitButton.dataset.submitArticle });
      if (error) throw error;
      showMessage("Article envoyé pour validation.");
    }
    await loadDashboard(activeUser);
  } catch (error) {
    showMessage(error.message || "Impossible de modifier l'article.", "error");
  }
}

async function moderate(event) {
  const publishProfile = event.target.closest("[data-publish-profile]");
  const reviewArticle = event.target.closest("[data-review-article]");
  if (!publishProfile && !reviewArticle) return;
  showMessage("");

  try {
    const result = publishProfile
      ? await memberClient.rpc("set_profile_publication", {
        target_profile_id: publishProfile.dataset.publishProfile,
        make_public: true
      })
      : await memberClient.rpc("review_article", {
        target_article_id: reviewArticle.dataset.reviewArticle,
        target_status: reviewArticle.dataset.status
      });
    if (result.error) throw result.error;
    await loadDashboard(activeUser);
    showMessage("Modération enregistrée.");
  } catch (error) {
    showMessage(error.message || "Impossible d'enregistrer la modération.", "error");
  }
}

try {
  memberClient = window.createRireSupabaseClient();
} catch (error) {
  configWarning.textContent = error.message;
  configWarning.hidden = false;
}

if (!memberClient) {
  configWarning.textContent = configWarning.textContent || "L'espace membre doit être relié à un projet Supabase. Renseignez son URL et sa clé publique dans supabase-config.js après avoir appliqué supabase/schema.sql.";
  configWarning.hidden = false;
  loginForm.querySelectorAll("input, button").forEach((element) => { element.disabled = true; });
  document.querySelector("#forgot-password").disabled = true;
}

loginForm.addEventListener("submit", (event) => {
  if (memberClient) signIn(event).catch((error) => showMessage(error.message, "error"));
});
profileForm.addEventListener("submit", saveProfile);
articleForm.addEventListener("submit", saveArticle);
document.querySelector("#member-articles").addEventListener("click", handleArticleAction);
document.querySelector("#admin-tools").addEventListener("click", moderate);
document.querySelector("#cancel-edit").addEventListener("click", () => {
  articleForm.reset();
  document.querySelector("#cancel-edit").hidden = true;
});
document.querySelector("#sign-out").addEventListener("click", async () => {
  const { error } = await memberClient.auth.signOut();
  if (error) showMessage(error.message, "error");
  else setAuthenticatedView(null);
});
document.querySelector("#forgot-password").addEventListener("click", async () => {
  if (!memberClient) return;
  const email = String(new FormData(loginForm).get("email") || "").trim();
  if (!email) {
    showMessage("Saisissez d'abord votre adresse e-mail.", "error");
    return;
  }
  const redirectTo = new URL("espace-membre.html", window.location.href).href;
  const { error } = await memberClient.auth.resetPasswordForEmail(email, { redirectTo });
  if (error) showMessage(error.message, "error");
  else showMessage("Si cette adresse possède un compte, un lien de réinitialisation lui sera envoyé.");
});

passwordForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const password = String(new FormData(passwordForm).get("password"));
  const { error } = await memberClient.auth.updateUser({ password });
  if (error) {
    showMessage(error.message, "error");
    return;
  }
  passwordRecovery.hidden = true;
  window.history.replaceState({}, document.title, window.location.pathname);
  const { data, error: userError } = await memberClient.auth.getUser();
  if (userError) showMessage(userError.message, "error");
  else {
    await loadDashboard(data.user);
    showMessage("Mot de passe modifié.");
  }
});

if (memberClient) {
  memberClient.auth.onAuthStateChange((event, session) => {
    if (event === "SIGNED_OUT") setAuthenticatedView(null);
    if (event === "PASSWORD_RECOVERY" && session) {
      loginView.hidden = true;
      dashboardView.hidden = true;
      passwordRecovery.hidden = false;
    }
  });
  memberClient.auth.getSession().then(({ data, error }) => {
    if (error) showMessage(error.message, "error");
    else if (data.session && new URLSearchParams(window.location.hash.slice(1)).get("type") !== "recovery") {
      loadDashboard(data.session.user).catch((loadError) => showMessage(loadError.message, "error"));
    }
  }).catch((error) => showMessage(error.message, "error"));
}
