import { describe, expect, it } from "vitest";
import { escapeLike } from "./like";

describe("escapeLike", () => {
  it("makes the LIKE wildcards and the escape character match themselves", () => {
    expect(escapeLike("%")).toBe("\\%");
    expect(escapeLike("_")).toBe("\\_");
    expect(escapeLike("a\\b")).toBe("a\\\\b");
    expect(escapeLike("50%_off")).toBe("50\\%\\_off");
  });

  it("leaves other text as it is", () => {
    expect(escapeLike("TA1L-50VA")).toBe("TA1L-50VA");
    expect(escapeLike("Fleet guard")).toBe("Fleet guard");
  });
});
