import type { AiSettings } from "#shared/ai";
import type { User } from "#shared/account";

interface AccountState {
  setup: boolean;
  user: User | null;
  users: User[];
  ai?: AiSettings;
  logLimit?: number;
}

export function useAccount() {
  const account = useState<AccountState>("account");
  const request = useRequestFetch();

  async function refresh() {
    account.value = await request("/api/account");
  }

  return { account, refresh };
}
