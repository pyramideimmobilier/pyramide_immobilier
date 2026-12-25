const ROUTES = {
  HOME: "/",
  SIGN_IN: "/sign-in",
  FORGOT_PASSWORD: "/forgot-password",
  RESET_PASSWORD: "/reset-password",
  SIGN_IN_WITH_OAUTH: "/signin-with-oauth",
  SIGN_UP: "/sign-up",

  LISTING_DETAIL: (id: string) => `/listings/${id}`,
  LISTINGS: "/listings",

  RESIDENCES: "/residences",
  RESIDENCE_DETAIL: (slug: string) => `/residences/${slug}`,

  // Dashboard Items Routes
  DASHBOARD: "/dashboard",
  WISHLIST: "/wishlist",
  CLIENTS_DASHBOARD: "/dashboard/clients",
  CLIENT_ADD: "/dashboard/clients/add",
  CLIENT_DETAIL: (id: string) => `/dashboard/clients/${id}`,
  LISTINGS_DASHBOARD: "/dashboard/listings",
  FEATURED_LISTINGS_DASHBOARD: "/dashboard/featured-listings",
  SOLD_LISTINGS_DASHBOARD: "/dashboard/listings?status=Vendu",
  LISTING_ADD: "/dashboard/listings/add",
  MATCHING: "/dashboard/matching",
  FOLLOWUPS: "/dashboard/follow-ups",
  NEW_FOLLOWUP: "/dashboard/follow-ups/new",
  FOLLOWUPS_LISTING: (listingId: string) =>
    `/dashboard/follow-ups/${listingId}`,
  LISTING_DETAIL_DASHBOARD: (id: string) => `/dashboard/listings/${id}`,
  LISTING_EDIT: (id: string) => `/dashboard/listings/${id}/edit`,
  DAILY_REPORT: "/dashboard/daily-report",
  TEAM_REPORT: "/dashboard/team-report",
  // Following one agent: clients, listings, suivis, visits
  AGENT_SUPERVISION: "/dashboard/agents",
  AGENT_SUPERVISION_DETAIL: (agentId: string) => `/dashboard/agents?agentId=${agentId}`,
  // User management
  USERS: "/dashboard/users",
  USER_ADD: "/dashboard/users/add",
  USER_DETAIL: (id: string) => `/dashboard/users/${id}`,
  // Messages
  MESSAGES: "/dashboard/messages",
  NOTIFICATIONS: "/dashboard/notifications",
  // Schedule & Planning
  SCHEDULE: "/dashboard/schedule",
  SCHEDULE_TODAY: "/dashboard/schedule?view=today",
  CALENDAR_SETTINGS: "/dashboard/settings/calendar",
  // Documents
  DOCUMENTS: "/dashboard/documents",
  // Visits
  VISITS: "/dashboard/visits",
  VISIT_DETAIL: (id: string) => `/dashboard/visits/${id}`,
  // Negotiations
  NEGOTIATIONS: "/dashboard/negotiations",
  DEAL_DONE_NEGOTIATIONS: "/dashboard/negotiations?status=DEAL_DONE",
  NEGOTIATION_DETAIL: (id: string) => `/dashboard/negotiations/${id}`,
  /** Old address of the requests page: it now sends to where each request is reviewed. */
  DEMANDES: "/dashboard/demandes",
  // Where the gérant reviews requests
  CLIENT_ARCHIVE_REQUESTS: "/dashboard/clients?view=archives",
  LISTING_ARCHIVE_REQUESTS: "/dashboard/listings?view=archives",
  NEGOTIATION_REQUESTS: "/dashboard/negotiations?status=PENDING_VERIFICATION",
  // Mes biens
  MES_BIENS: "/dashboard/mes-biens",
  // Résidences
  RESIDENCES_DASHBOARD: "/dashboard/residences",
  RESIDENCE_ADD: "/dashboard/residences/add",
  RESIDENCE_EDIT: (id: string) => `/dashboard/residences/${id}/edit`,
};

export default ROUTES;
