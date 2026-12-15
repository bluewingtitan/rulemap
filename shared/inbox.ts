export interface Inbox {
  id: string;
  name: string;
  host: string;
  port: number;
  security: "tls" | "starttls";
  username: string;
}
