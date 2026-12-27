/** How a client is written in the list and in its panel. */

export const clientName = (client: Pick<Client, "firstName" | "lastName" | "referenceCode">) =>
  [client.firstName, client.lastName].filter(Boolean).join(" ") || client.referenceCode;

/** 26/12/2026 */
export const formatDay = (date: string | Date) =>
  new Date(date).toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "Africa/Algiers" });

/** +213550001047 is read 0550 00 10 47; other countries keep their number as recorded. */
export const formatPhone = (phone: string) => {
  const local = phone.replace(/\s/g, "").match(/^\+213(\d{3})(\d{2})(\d{2})(\d{2})$/);
  return local ? `0${local[1]} ${local[2]} ${local[3]} ${local[4]}` : phone;
};
