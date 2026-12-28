use soroban_sdk::{contracterror, contracttype, Address, String};

pub const MINUTE: u64 = 60;
pub const DAY: u64 = 24 * 60 * MINUTE;

/// A result can always be objected to for at least this long.
pub const MIN_OBJECTION: u64 = MINUTE;
pub const MAX_OBJECTION: u64 = 7 * DAY;
/// A refund waits at least this long, however short the objection period is.
pub const MIN_REFUND_WAIT: u64 = DAY;
pub const MAX_RESULT_DUE: u64 = 60 * DAY;

/// At about five seconds a ledger.
pub const LEDGERS_PER_DAY: u32 = 17_280;

/// Shares are in basis points: 10,000 is the whole purse.
pub const WHOLE: u32 = 10_000;
pub const HALF: u32 = 5_000;
/// 10 XLM. Well above the minimum balance, so a payment can't fail for being too small.
pub const MIN_SHARE: i128 = 10 * 10_000_000;

pub const MIN_TEAMS: u32 = 2;
pub const MAX_TEAMS: u32 = 32;
pub const MAX_NAME: u32 = 64;
pub const MAX_LINK: u32 = 200;

#[contracttype]
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum State {
    /// The purse is locked and teams are checking in. The organiser can still cancel.
    Open,
    /// The team list is final and the organiser can't cancel.
    Started,
    /// A result is waiting for signatures, or for the objection period to end.
    Posted,
    /// Someone objected to the result. The referee's next post is final.
    Frozen,
    /// The organiser asked for a refund and it is waiting.
    RefundPending,
    /// The result is final, but a winner's account refused its payment. Anyone can try again.
    PaymentDue,
    Paid,
    Refunded,
    Cancelled,
}

/// What an objection is against, so it can't land on something the signer hadn't seen.
#[contracttype]
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Decision {
    Result,
    Refund,
}

#[contracttype]
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Team {
    pub name: String,
    pub captain_name: String,
    /// Signs for the team, and is where the team is paid.
    pub captain: Address,
}

/// What the organiser chooses. None of it can be changed later.
#[contracttype]
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct NewTournament {
    pub name: String,
    pub link: String,
    pub referee: Address,
    pub amount: i128,
    pub first_bps: u32,
    pub result_due: u64,
    pub objection_secs: u64,
}

#[contracttype]
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Tournament {
    pub name: String,
    pub link: String,
    pub organiser: Address,
    pub referee: Address,
    pub amount: i128,
    pub first_bps: u32,
    pub result_due: u64,
    pub objection_secs: u64,
    pub state: State,
    /// First and second place, as positions in the team list. Empty until a result is posted.
    pub first: Option<u32>,
    pub second: Option<u32>,
    pub first_signed: bool,
    pub second_signed: bool,
    /// Whether each place has its money. Second counts as paid if it gets no share.
    pub first_paid: bool,
    pub second_paid: bool,
    /// When the open result or refund can be completed. Zero when nothing is waiting.
    pub settles_at: u64,
    /// Set for good once a captain objects to a refund.
    pub refunds_ended: bool,
}

#[contracttype]
#[derive(Clone)]
pub enum Key {
    Xlm,
    Count,
    Tournament(u32),
    Teams(u32),
}

/// Each description is part of the contract's public interface. The app and the demo show it as is.
/// Numbers start above 100 so they can't be confused with the XLM token contract's own errors.
#[contracterror]
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord)]
#[repr(u32)]
pub enum Error {
    /// There is no tournament with that number.
    NotFound = 101,
    /// Names need 1 to 64 characters, and the link at most 200.
    BadName = 102,
    /// The purse must be more than zero.
    BadAmount = 103,
    /// First place must get between half and all of the purse.
    BadSplit = 104,
    /// Each paid place must get at least 10 XLM.
    ShareTooSmall = 105,
    /// The result must be due in the future, within 60 days.
    BadResultDue = 106,
    /// The objection period must be between 60 seconds and 7 days.
    BadObjectionPeriod = 107,
    /// The organiser, the referee and every captain must be different people.
    SameAddress = 108,

    /// The tournament has started, so the team list is final and the purse can't be pulled.
    AlreadyStarted = 110,
    /// The tournament hasn't started yet.
    NotStarted = 111,
    /// The result is already due, so it's too late to start.
    StartTooLate = 112,
    /// That team or captain is already checked in.
    TeamTwice = 113,
    /// This tournament already has 32 teams.
    TeamLimit = 114,
    /// At least two teams must be checked in.
    NotEnoughTeams = 115,
    /// The team list has changed since you read it. Read it again before starting.
    ListChanged = 116,

    /// Only this tournament's referee can post the result.
    NotReferee = 120,
    /// First and second must be two different teams on the list.
    BadPlacing = 121,
    /// A result has already been posted.
    ResultAlreadyPosted = 122,
    /// Only the captains named first and second can sign the result.
    NotFinalist = 123,
    /// That isn't the result the referee posted. Read it again before signing.
    ResultChanged = 124,
    /// You have already signed this result.
    AlreadySigned = 125,
    /// There is no result waiting for signatures.
    NothingToSign = 126,
    /// Someone objected, so this post must be the final ruling. It pays at once.
    RulingNeeded = 127,
    /// Nobody has objected to a result, so there is nothing to rule on.
    NothingToRule = 128,

    /// Only checked-in captains can object, or the organiser if it's a result.
    CannotObject = 130,
    /// There is no result or refund waiting that could be objected to.
    NothingToObject = 131,
    /// The objection period has ended.
    ObjectionClosed = 132,
    /// What you objected to is no longer what's waiting. Read it again before objecting.
    DecisionChanged = 133,

    /// The organiser can only ask for a refund once the result is overdue.
    RefundTooEarly = 140,
    /// A captain objected to a refund, so this purse can only be paid to winners.
    RefundsEnded = 141,
    /// A refund has already been asked for.
    RefundAlreadyAsked = 142,

    /// The waiting period hasn't ended yet.
    NotYet = 150,
    /// There is no result or refund waiting to be completed.
    NothingToSettle = 151,
    /// This tournament is finished: the money has been paid out or returned.
    Finished = 152,
    /// The winner's account still can't take the payment. It stays locked for them.
    PaymentRefused = 153,
}
