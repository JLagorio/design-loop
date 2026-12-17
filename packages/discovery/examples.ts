// Preserve stories in the source graph. Exclude illustrative consumers from
// production reuse, architecture, and missing-story denominators.
export const example = /(?:^|\/)(?:__tests__|__fixtures__|__mocks__|tests?|specs?|stories|fixtures?|examples?|mocks?|demos?)(?:\/|$)|\.(?:story|stories|spec|test|demo|generated|d)\.[^./]+(?:$|#)/i
