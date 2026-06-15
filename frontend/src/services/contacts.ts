import api from "./api";

export async function getContacts() {
  const response = await api.get("/contacts");
  return response.data;
}