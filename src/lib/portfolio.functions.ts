import { createServerFn } from "@tanstack/react-start";
import {
  type CreateFinancialGoalInput,
  type CreateInvestmentInput,
  type DeleteGoalInput,
  type DeleteInvestmentInput,
  type FinancialGoal,
  type InvestmentRecord,
  type PortfolioMutationResult,
  type UserPortfolio,
  createFinancialGoalSchema,
  createInvestmentSchema,
  deleteGoalSchema,
  deleteInvestmentSchema,
} from "@/lib/portfolio.types";

export const getUserPortfolioFn = createServerFn({ method: "GET" }).handler(
  async (): Promise<UserPortfolio | null> => {
    const { getUserPortfolioForCurrentUser } = await import("./portfolio.server");
    return getUserPortfolioForCurrentUser();
  },
);

export const createFinancialGoalFn = createServerFn({ method: "POST" })
  .inputValidator((data: CreateFinancialGoalInput) => createFinancialGoalSchema.parse(data))
  .handler(async ({ data }): Promise<PortfolioMutationResult<FinancialGoal>> => {
    const { createFinancialGoalForUser } = await import("./portfolio.server");
    return createFinancialGoalForUser(data);
  });

export const createInvestmentFn = createServerFn({ method: "POST" })
  .inputValidator((data: CreateInvestmentInput) => createInvestmentSchema.parse(data))
  .handler(async ({ data }): Promise<PortfolioMutationResult<InvestmentRecord>> => {
    const { createInvestmentForUser } = await import("./portfolio.server");
    return createInvestmentForUser(data);
  });

export const deleteFinancialGoalFn = createServerFn({ method: "POST" })
  .inputValidator((data: DeleteGoalInput) => deleteGoalSchema.parse(data))
  .handler(async ({ data }): Promise<PortfolioMutationResult<{ id: string }>> => {
    const { deleteFinancialGoalForUser } = await import("./portfolio.server");
    return deleteFinancialGoalForUser(data);
  });

export const deleteInvestmentFn = createServerFn({ method: "POST" })
  .inputValidator((data: DeleteInvestmentInput) => deleteInvestmentSchema.parse(data))
  .handler(async ({ data }): Promise<PortfolioMutationResult<{ id: string }>> => {
    const { deleteInvestmentForUser } = await import("./portfolio.server");
    return deleteInvestmentForUser(data);
  });
