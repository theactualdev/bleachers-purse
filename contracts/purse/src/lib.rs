#![no_std]
//! Prize money that is locked before a tournament starts and paid by rules nobody can change.
//!
//! Once a tournament has started, the organiser can't take the purse back unless every team lets
//! a refund go through, and only the two teams the referee names can be paid.
//!
//! There is no admin and no way to upgrade this contract.

mod types;

#[cfg(test)]
mod test;

pub use types::*;

use soroban_sdk::{
    contract, contractevent, contractimpl, token::TokenClient, xdr::ToXdr, Address, BytesN, Env,
    String, Vec,
};

#[contractevent]
pub struct Created {
    #[topic]
    pub id: u32,
    pub organiser: Address,
    pub referee: Address,
    pub amount: i128,
}

#[contractevent]
pub struct CheckedIn {
    #[topic]
    pub id: u32,
    pub team: Team,
}

#[contractevent]
pub struct Started {
    #[topic]
    pub id: u32,
    pub list_hash: BytesN<32>,
}

#[contractevent]
pub struct ResultPosted {
    #[topic]
    pub id: u32,
    pub first: u32,
    pub second: u32,
    pub is_ruling: bool,
}

#[contractevent]
pub struct Signed {
    #[topic]
    pub id: u32,
    pub captain: Address,
}

#[contractevent]
pub struct Objected {
    #[topic]
    pub id: u32,
    pub by: Address,
}

#[contractevent]
pub struct RefundAsked {
    #[topic]
    pub id: u32,
    pub settles_at: u64,
}

#[contractevent]
pub struct PaidOut {
    #[topic]
    pub id: u32,
    pub to: Address,
    pub amount: i128,
}

/// A winner's account refused its payment. The money stays locked for them.
#[contractevent]
pub struct PaymentHeld {
    #[topic]
    pub id: u32,
    pub to: Address,
    pub amount: i128,
}

#[contractevent]
pub struct Returned {
    #[topic]
    pub id: u32,
    pub to: Address,
    pub amount: i128,
}

#[contract]
pub struct Purse;

#[contractimpl]
impl Purse {
    pub fn __constructor(env: Env, xlm: Address) {
        env.storage().instance().set(&Key::Xlm, &xlm);
        env.storage().instance().set(&Key::Count, &0u32);
    }

    /// Locks the purse and opens check-in. Returns the tournament's number.
    pub fn create(env: Env, organiser: Address, details: NewTournament) -> Result<u32, Error> {
        organiser.require_auth();
        check_name(&details.name)?;
        if details.link.len() > MAX_LINK {
            return Err(Error::BadName);
        }
        if details.referee == organiser || details.referee == env.current_contract_address() {
            return Err(Error::SameAddress);
        }
        check_money(details.amount, details.first_bps)?;
        let now = env.ledger().timestamp();
        if details.result_due <= now || details.result_due > now + MAX_RESULT_DUE {
            return Err(Error::BadResultDue);
        }
        if !(MIN_OBJECTION..=MAX_OBJECTION).contains(&details.objection_secs) {
            return Err(Error::BadObjectionPeriod);
        }

        let id = Self::count(env.clone());
        env.storage().instance().set(&Key::Count, &(id + 1));
        let tournament = Tournament {
            name: details.name,
            link: details.link,
            organiser: organiser.clone(),
            referee: details.referee.clone(),
            amount: details.amount,
            first_bps: details.first_bps,
            result_due: details.result_due,
            objection_secs: details.objection_secs,
            state: State::Open,
            first: None,
            second: None,
            first_signed: false,
            second_signed: false,
            first_paid: false,
            second_paid: false,
            settles_at: 0,
            refunds_ended: false,
        };
        save_teams(&env, id, &Vec::new(&env));
        save(&env, id, &tournament);
        xlm(&env).transfer(&organiser, &env.current_contract_address(), &details.amount);
        Created {
            id,
            organiser,
            referee: details.referee,
            amount: details.amount,
        }
        .publish(&env);
        Ok(id)
    }

    /// The referee adds a team they have checked in face to face. Returns its place in the list.
    pub fn check_in(env: Env, id: u32, team: Team) -> Result<u32, Error> {
        let tournament = load(&env, id)?;
        tournament.referee.require_auth();
        must_be_open(&tournament)?;
        check_name(&team.name)?;
        check_name(&team.captain_name)?;
        if team.captain == tournament.organiser
            || team.captain == tournament.referee
            || team.captain == env.current_contract_address()
        {
            return Err(Error::SameAddress);
        }
        let mut teams = load_teams(&env, id)?;
        if teams.len() >= MAX_TEAMS {
            return Err(Error::TeamLimit);
        }
        if teams
            .iter()
            .any(|other| other.captain == team.captain || other.name == team.name)
        {
            return Err(Error::TeamTwice);
        }
        let index = teams.len();
        teams.push_back(team.clone());
        save_teams(&env, id, &teams);
        save(&env, id, &tournament);
        CheckedIn { id, team }.publish(&env);
        Ok(index)
    }

    /// The organiser signs the exact team list. After this the list is final and the purse can't
    /// be pulled.
    pub fn start(env: Env, id: u32, list_hash: BytesN<32>) -> Result<(), Error> {
        let mut tournament = load(&env, id)?;
        tournament.organiser.require_auth();
        must_be_open(&tournament)?;
        if env.ledger().timestamp() >= tournament.result_due {
            return Err(Error::StartTooLate);
        }
        let teams = load_teams(&env, id)?;
        if teams.len() < MIN_TEAMS {
            return Err(Error::NotEnoughTeams);
        }
        if hash_of(&env, &teams) != list_hash {
            return Err(Error::ListChanged);
        }
        tournament.state = State::Started;
        save_teams(&env, id, &teams);
        save(&env, id, &tournament);
        Started { id, list_hash }.publish(&env);
        Ok(())
    }

    /// Before the start only, the organiser takes the purse back.
    pub fn cancel(env: Env, id: u32) -> Result<(), Error> {
        let mut tournament = load(&env, id)?;
        tournament.organiser.require_auth();
        must_be_open(&tournament)?;
        tournament.state = State::Cancelled;
        save(&env, id, &tournament);
        give_back(&env, id, &tournament);
        Ok(())
    }

    /// The referee names first and second place. After an objection to a result, this is the
    /// ruling: it is final and pays at once. The referee says which one they mean with `is_ruling`,
    /// so a first post sent twice by accident can't become a ruling.
    pub fn post_result(
        env: Env,
        id: u32,
        by: Address,
        first: u32,
        second: u32,
        is_ruling: bool,
    ) -> Result<(), Error> {
        by.require_auth();
        let mut tournament = load(&env, id)?;
        if by != tournament.referee {
            return Err(Error::NotReferee);
        }
        match (tournament.state, is_ruling) {
            (State::Started | State::RefundPending, false) | (State::Frozen, true) => {}
            (State::Started | State::RefundPending, true) => return Err(Error::NothingToRule),
            (State::Frozen, false) => return Err(Error::RulingNeeded),
            (State::Open, _) => return Err(Error::NotStarted),
            (State::Posted | State::PaymentDue, _) => return Err(Error::ResultAlreadyPosted),
            (State::Paid | State::Refunded | State::Cancelled, _) => return Err(Error::Finished),
        }
        let teams = load_teams(&env, id)?;
        if first == second || first >= teams.len() || second >= teams.len() {
            return Err(Error::BadPlacing);
        }
        tournament.first = Some(first);
        tournament.second = Some(second);
        tournament.first_signed = false;
        tournament.second_signed = false;
        ResultPosted {
            id,
            first,
            second,
            is_ruling,
        }
        .publish(&env);
        if is_ruling {
            return pay(&env, id, tournament, &teams);
        }
        tournament.state = State::Posted;
        tournament.settles_at = env.ledger().timestamp() + tournament.objection_secs;
        save_teams(&env, id, &teams);
        save(&env, id, &tournament);
        Ok(())
    }

    /// A captain named first or second signs that exact result. When both have signed, with the
    /// referee's post as the third signature, it pays at once.
    pub fn sign(env: Env, id: u32, captain: Address, first: u32, second: u32) -> Result<(), Error> {
        captain.require_auth();
        let mut tournament = load(&env, id)?;
        must_not_be_finished(&tournament)?;
        if tournament.state != State::Posted {
            return Err(Error::NothingToSign);
        }
        if (tournament.first, tournament.second) != (Some(first), Some(second)) {
            return Err(Error::ResultChanged);
        }
        let teams = load_teams(&env, id)?;
        let signed = if captain == captain_at(&teams, first)? {
            &mut tournament.first_signed
        } else if captain == captain_at(&teams, second)? {
            &mut tournament.second_signed
        } else {
            return Err(Error::NotFinalist);
        };
        if *signed {
            return Err(Error::AlreadySigned);
        }
        *signed = true;
        Signed { id, captain }.publish(&env);
        if tournament.first_signed && tournament.second_signed {
            return pay(&env, id, tournament, &teams);
        }
        save(&env, id, &tournament);
        Ok(())
    }

    /// Stops a result or a refund while it is waiting. An objection to a result freezes the money
    /// until the referee posts again. An objection to a refund ends refunds for good.
    pub fn object(env: Env, id: u32, by: Address, against: Decision) -> Result<(), Error> {
        by.require_auth();
        let mut tournament = load(&env, id)?;
        must_not_be_finished(&tournament)?;
        let is_captain = load_teams(&env, id)?.iter().any(|team| team.captain == by);
        let (waiting, allowed, next) = match tournament.state {
            State::Posted => (
                Decision::Result,
                is_captain || by == tournament.organiser,
                State::Frozen,
            ),
            State::RefundPending => (Decision::Refund, is_captain, State::Started),
            _ => return Err(Error::NothingToObject),
        };
        if against != waiting {
            return Err(Error::DecisionChanged);
        }
        if !allowed {
            return Err(Error::CannotObject);
        }
        if env.ledger().timestamp() >= tournament.settles_at {
            return Err(Error::ObjectionClosed);
        }
        if against == Decision::Refund {
            tournament.refunds_ended = true;
        }
        tournament.state = next;
        tournament.settles_at = 0;
        save(&env, id, &tournament);
        Objected { id, by }.publish(&env);
        Ok(())
    }

    /// Once the result is overdue, the organiser can ask for the purse back. It waits at least a
    /// day, and any captain can stop it.
    pub fn refund(env: Env, id: u32) -> Result<(), Error> {
        let mut tournament = load(&env, id)?;
        tournament.organiser.require_auth();
        match tournament.state {
            State::Started => {}
            State::Open => return Err(Error::NotStarted),
            State::Posted | State::Frozen | State::PaymentDue => {
                return Err(Error::ResultAlreadyPosted)
            }
            State::RefundPending => return Err(Error::RefundAlreadyAsked),
            State::Paid | State::Refunded | State::Cancelled => return Err(Error::Finished),
        }
        if tournament.refunds_ended {
            return Err(Error::RefundsEnded);
        }
        let now = env.ledger().timestamp();
        if now < tournament.result_due {
            return Err(Error::RefundTooEarly);
        }
        tournament.state = State::RefundPending;
        tournament.settles_at = now + tournament.objection_secs.max(MIN_REFUND_WAIT);
        save(&env, id, &tournament);
        RefundAsked {
            id,
            settles_at: tournament.settles_at,
        }
        .publish(&env);
        Ok(())
    }

    /// Anyone can complete a result or a refund once its waiting period has ended, or try again to
    /// pay a winner whose account refused the money.
    pub fn settle(env: Env, id: u32) -> Result<(), Error> {
        let mut tournament = load(&env, id)?;
        must_not_be_finished(&tournament)?;
        if !matches!(
            tournament.state,
            State::Posted | State::RefundPending | State::PaymentDue
        ) {
            return Err(Error::NothingToSettle);
        }
        if env.ledger().timestamp() < tournament.settles_at {
            return Err(Error::NotYet);
        }
        if tournament.state != State::RefundPending {
            let teams = load_teams(&env, id)?;
            return pay(&env, id, tournament, &teams);
        }
        tournament.state = State::Refunded;
        save(&env, id, &tournament);
        give_back(&env, id, &tournament);
        Ok(())
    }

    pub fn get(env: Env, id: u32) -> Result<Tournament, Error> {
        load(&env, id)
    }

    pub fn teams(env: Env, id: u32) -> Result<Vec<Team>, Error> {
        load_teams(&env, id)
    }

    /// What the organiser signs to start: SHA-256 of the team list.
    pub fn list_hash(env: Env, id: u32) -> Result<BytesN<32>, Error> {
        Ok(hash_of(&env, &load_teams(&env, id)?))
    }

    pub fn count(env: Env) -> u32 {
        env.storage().instance().get(&Key::Count).unwrap_or(0)
    }
}

/// First and second place's money. Second rounds down and first gets the rest, so the two always
/// add up to the purse.
fn shares(amount: i128, first_bps: u32) -> (i128, i128) {
    let second = amount * i128::from(WHOLE - first_bps) / i128::from(WHOLE);
    (amount - second, second)
}

fn check_money(amount: i128, first_bps: u32) -> Result<(), Error> {
    // XLM balances are 64-bit, which also keeps the share calculation from overflowing.
    if amount <= 0 || amount > i128::from(i64::MAX) {
        return Err(Error::BadAmount);
    }
    if !(HALF..=WHOLE).contains(&first_bps) {
        return Err(Error::BadSplit);
    }
    let (first, second) = shares(amount, first_bps);
    if first < MIN_SHARE || (first_bps < WHOLE && second < MIN_SHARE) {
        return Err(Error::ShareTooSmall);
    }
    Ok(())
}

fn check_name(name: &String) -> Result<(), Error> {
    if name.is_empty() || name.len() > MAX_NAME {
        return Err(Error::BadName);
    }
    Ok(())
}

fn must_not_be_finished(tournament: &Tournament) -> Result<(), Error> {
    match tournament.state {
        State::Paid | State::Refunded | State::Cancelled => Err(Error::Finished),
        _ => Ok(()),
    }
}

fn must_be_open(tournament: &Tournament) -> Result<(), Error> {
    must_not_be_finished(tournament)?;
    if tournament.state != State::Open {
        return Err(Error::AlreadyStarted);
    }
    Ok(())
}

fn captain_at(teams: &Vec<Team>, index: u32) -> Result<Address, Error> {
    Ok(teams.get(index).ok_or(Error::BadPlacing)?.captain)
}

/// Pays each place that hasn't had its money yet. An account can refuse a payment, and its owner can
/// make it do so on purpose, so a refusal never holds up the other winner.
fn pay(env: &Env, id: u32, mut tournament: Tournament, teams: &Vec<Team>) -> Result<(), Error> {
    let (Some(first), Some(second)) = (tournament.first, tournament.second) else {
        return Err(Error::NothingToSettle);
    };
    let (first_share, second_share) = shares(tournament.amount, tournament.first_bps);
    let before = (tournament.first_paid, tournament.second_paid);
    let retrying = tournament.state == State::PaymentDue;

    // Saved as paid before any money moves, then corrected if an account refuses.
    tournament.state = State::Paid;
    tournament.first_paid = true;
    tournament.second_paid = true;
    tournament.settles_at = 0;
    save(env, id, &tournament);

    let first_paid = before.0 || pay_place(env, id, captain_at(teams, first)?, first_share);
    let second_paid = before.1
        || second_share == 0
        || pay_place(env, id, captain_at(teams, second)?, second_share);
    if first_paid && second_paid {
        return Ok(());
    }
    if retrying && (first_paid, second_paid) == before {
        return Err(Error::PaymentRefused);
    }
    tournament.state = State::PaymentDue;
    tournament.first_paid = first_paid;
    tournament.second_paid = second_paid;
    save(env, id, &tournament);
    Ok(())
}

/// Returns whether the money arrived.
fn pay_place(env: &Env, id: u32, to: Address, amount: i128) -> bool {
    let sent = xlm(env).try_transfer(&env.current_contract_address(), &to, &amount);
    let arrived = matches!(sent, Ok(Ok(())));
    if arrived {
        PaidOut { id, to, amount }.publish(env);
    } else {
        PaymentHeld { id, to, amount }.publish(env);
    }
    arrived
}

fn give_back(env: &Env, id: u32, tournament: &Tournament) {
    let to = tournament.organiser.clone();
    let amount = tournament.amount;
    xlm(env).transfer(&env.current_contract_address(), &to, &amount);
    Returned { id, to, amount }.publish(env);
}

fn hash_of(env: &Env, teams: &Vec<Team>) -> BytesN<32> {
    env.crypto().sha256(&teams.to_xdr(env)).to_bytes()
}

fn xlm(env: &Env) -> TokenClient<'_> {
    let address: Address = env.storage().instance().get(&Key::Xlm).unwrap();
    TokenClient::new(env, &address)
}

fn load(env: &Env, id: u32) -> Result<Tournament, Error> {
    env.storage()
        .persistent()
        .get(&Key::Tournament(id))
        .ok_or(Error::NotFound)
}

fn load_teams(env: &Env, id: u32) -> Result<Vec<Team>, Error> {
    env.storage()
        .persistent()
        .get(&Key::Teams(id))
        .ok_or(Error::NotFound)
}

/// Saving a tournament also renews it, its team list and the contract for as long as the network
/// allows, because Stellar archives anything that isn't renewed. Skipped if renewed in the last day.
fn save(env: &Env, id: u32, tournament: &Tournament) {
    let longest = env.storage().max_ttl();
    let renew_below = longest.saturating_sub(LEDGERS_PER_DAY);
    let persistent = env.storage().persistent();
    persistent.set(&Key::Tournament(id), tournament);
    persistent.extend_ttl(&Key::Tournament(id), renew_below, longest);
    persistent.extend_ttl(&Key::Teams(id), renew_below, longest);
    env.storage().instance().extend_ttl(renew_below, longest);
}

fn save_teams(env: &Env, id: u32, teams: &Vec<Team>) {
    env.storage().persistent().set(&Key::Teams(id), teams);
}
