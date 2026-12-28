extern crate std;

use super::*;
use soroban_sdk::{
    testutils::{
        storage::{Instance as _, Persistent as _},
        Address as _, EnvTestConfig, Events as _, IssuerFlags, Ledger,
    },
    token::{StellarAssetClient, TokenClient},
    Address, BytesN, Env, Event as _, String,
};
use std::vec::Vec as StdVec;

const XLM: i128 = 10_000_000;
const NOW: u64 = 1_800_000_000;
const HOUR: u64 = 3_600;
const START_BALANCE: i128 = 1_000_000 * XLM;

macro_rules! refuses {
    ($call:expr, $error:expr) => {
        assert_eq!($call.err(), Some(Ok($error)))
    };
}

struct Setup {
    env: Env,
    purse: PurseClient<'static>,
    xlm: TokenClient<'static>,
    /// Can make an address refuse payments, which a real account's owner can do to themselves.
    bank: StellarAssetClient<'static>,
    organiser: Address,
    referee: Address,
}

fn setup() -> Setup {
    // Snapshots of every test's ledger aren't used here, and writing them is slow.
    let env = Env::new_with_config(EnvTestConfig {
        capture_snapshot_at_drop: false,
    });
    env.mock_all_auths();
    env.ledger().set_timestamp(NOW);
    let asset = env.register_stellar_asset_contract_v2(Address::generate(&env));
    asset.issuer().set_flag(IssuerFlags::RevocableFlag);
    let token = asset.address();
    let contract = env.register(Purse, (token.clone(),));
    let organiser = Address::generate(&env);
    let bank = StellarAssetClient::new(&env, &token);
    bank.mint(&organiser, &START_BALANCE);
    Setup {
        purse: PurseClient::new(&env, &contract),
        xlm: TokenClient::new(&env, &token),
        bank,
        referee: Address::generate(&env),
        organiser,
        env,
    }
}

impl Setup {
    fn text(&self, s: &str) -> String {
        String::from_str(&self.env, s)
    }

    fn details(&self) -> NewTournament {
        NewTournament {
            name: self.text("Harbour Cup"),
            link: self.text("https://bleacherss.vercel.app/c/1"),
            referee: self.referee.clone(),
            amount: 100 * XLM,
            first_bps: 7_000,
            result_due: NOW + 7 * DAY,
            objection_secs: HOUR,
        }
    }

    fn team(&self, n: u32) -> Team {
        Team {
            name: self.text(&std::format!("Team {n}")),
            captain_name: self.text(&std::format!("Captain {n}")),
            captain: Address::generate(&self.env),
        }
    }

    fn open_with(&self, details: NewTournament, teams: u32) -> (u32, StdVec<Address>) {
        let id = self.purse.create(&self.organiser, &details);
        let captains = (0..teams)
            .map(|n| {
                let team = self.team(n);
                assert_eq!(self.purse.check_in(&id, &team), n);
                team.captain
            })
            .collect();
        (id, captains)
    }

    fn started_with(&self, details: NewTournament, teams: u32) -> (u32, StdVec<Address>) {
        let (id, captains) = self.open_with(details, teams);
        self.purse.start(&id, &self.purse.list_hash(&id));
        (id, captains)
    }

    fn started(&self) -> (u32, StdVec<Address>) {
        self.started_with(self.details(), 4)
    }

    /// Team 0 first, team 1 second.
    fn posted(&self) -> (u32, StdVec<Address>) {
        let (id, captains) = self.started();
        self.purse.post_result(&id, &self.referee, &0, &1, &false);
        (id, captains)
    }

    fn at(&self, time: u64) {
        self.env.ledger().set_timestamp(time);
    }

    fn state(&self, id: u32) -> State {
        self.purse.get(&id).state
    }

    fn locked(&self) -> i128 {
        self.xlm.balance(&self.purse.address)
    }

    fn assert_paid(&self, id: u32, first: &Address, second: &Address) {
        assert_eq!(self.state(id), State::Paid);
        assert_eq!(self.xlm.balance(first), 70 * XLM);
        assert_eq!(self.xlm.balance(second), 30 * XLM);
        assert_eq!(self.locked(), 0);
    }
}

// Rule 1: create

#[test]
fn create_locks_the_purse() {
    let s = setup();
    let id = s.purse.create(&s.organiser, &s.details());
    assert_eq!(s.env.auths()[0].0, s.organiser);
    assert_eq!(s.locked(), 100 * XLM);
    assert_eq!(s.xlm.balance(&s.organiser), START_BALANCE - 100 * XLM);
    assert_eq!(s.state(id), State::Open);
    assert_eq!(s.purse.count(), 1);
}

#[test]
fn create_refuses_bad_details() {
    let s = setup();
    let with = |change: &dyn Fn(&mut NewTournament)| {
        let mut details = s.details();
        change(&mut details);
        s.purse.try_create(&s.organiser, &details)
    };
    refuses!(with(&|d| d.name = s.text("")), Error::BadName);
    refuses!(with(&|d| d.name = s.text(&"x".repeat(65))), Error::BadName);
    refuses!(with(&|d| d.link = s.text(&"x".repeat(201))), Error::BadName);
    refuses!(with(&|d| d.amount = 0), Error::BadAmount);
    refuses!(with(&|d| d.amount = -100 * XLM), Error::BadAmount);
    refuses!(with(&|d| d.amount = i128::MAX), Error::BadAmount);
    refuses!(with(&|d| d.first_bps = 4_999), Error::BadSplit);
    refuses!(with(&|d| d.first_bps = 10_001), Error::BadSplit);
    refuses!(with(&|d| d.amount = 33 * XLM), Error::ShareTooSmall);
    refuses!(with(&|d| d.first_bps = 9_999), Error::ShareTooSmall);
    refuses!(with(&|d| d.result_due = NOW), Error::BadResultDue);
    refuses!(
        with(&|d| d.result_due = NOW + 60 * DAY + 1),
        Error::BadResultDue
    );
    refuses!(with(&|d| d.objection_secs = 59), Error::BadObjectionPeriod);
    refuses!(
        with(&|d| d.objection_secs = 7 * DAY + 1),
        Error::BadObjectionPeriod
    );
    refuses!(
        with(&|d| d.referee = s.organiser.clone()),
        Error::SameAddress
    );
    refuses!(
        with(&|d| d.referee = s.purse.address.clone()),
        Error::SameAddress
    );
    assert_eq!(s.locked(), 0);
    refuses!(s.purse.try_get(&0), Error::NotFound);
}

#[test]
fn create_accepts_the_largest_details() {
    let s = setup();
    let mut details = s.details();
    details.name = s.text(&"x".repeat(64));
    details.link = s.text(&"x".repeat(200));
    details.result_due = NOW + 60 * DAY;
    details.objection_secs = 7 * DAY;
    let id = s.purse.create(&s.organiser, &details);
    let mut team = s.team(0);
    team.name = s.text(&"x".repeat(64));
    team.captain_name = s.text(&"y".repeat(64));
    s.purse.check_in(&id, &team);
    assert_eq!(s.purse.teams(&id).get(0), Some(team));

    details.result_due = NOW + 1;
    details.objection_secs = 60;
    s.purse.create(&s.organiser, &details);
}

#[test]
fn create_needs_the_money() {
    let s = setup();
    let mut details = s.details();
    details.amount = START_BALANCE + 1;
    let error = s.purse.try_create(&s.organiser, &details).err().unwrap();
    // The token contract's refusal must not look like one of ours.
    assert!(!matches!(error, Ok(ours) if (ours as u32) > 100));
    assert_eq!(s.locked(), 0);
    assert_eq!(s.purse.count(), 0);
}

// Rule 2: check in

#[test]
fn check_in_needs_the_referee() {
    let s = setup();
    let (id, _) = s.open_with(s.details(), 0);
    s.purse.check_in(&id, &s.team(0));
    let auths = s.env.auths();
    assert_eq!(auths.len(), 1);
    assert_eq!(auths[0].0, s.referee);
}

#[test]
fn check_in_refuses_duplicates_and_a_33rd_team() {
    let s = setup();
    let (id, captains) = s.open_with(s.details(), 32);
    refuses!(s.purse.try_check_in(&id, &s.team(32)), Error::TeamLimit);

    let (id, _) = s.open_with(s.details(), 0);
    let first = s.team(0);
    s.purse.check_in(&id, &first);
    let mut same_name = s.team(1);
    same_name.name = first.name.clone();
    refuses!(s.purse.try_check_in(&id, &same_name), Error::TeamTwice);
    let mut same_captain = s.team(1);
    same_captain.captain = first.captain.clone();
    refuses!(s.purse.try_check_in(&id, &same_captain), Error::TeamTwice);
    for taken in [&s.organiser, &s.referee, &s.purse.address] {
        let mut team = s.team(1);
        team.captain = taken.clone();
        refuses!(s.purse.try_check_in(&id, &team), Error::SameAddress);
    }
    let mut unnamed = s.team(1);
    unnamed.captain_name = s.text("");
    refuses!(s.purse.try_check_in(&id, &unnamed), Error::BadName);
    let mut unnamed = s.team(1);
    unnamed.name = s.text("");
    refuses!(s.purse.try_check_in(&id, &unnamed), Error::BadName);
    unnamed.name = s.text(&"x".repeat(65));
    refuses!(s.purse.try_check_in(&id, &unnamed), Error::BadName);
    assert_eq!(captains.len(), 32);
}

// Rule 3: start

#[test]
fn start_needs_the_exact_list() {
    let s = setup();
    let (id, _) = s.open_with(s.details(), 1);
    refuses!(
        s.purse.try_start(&id, &s.purse.list_hash(&id)),
        Error::NotEnoughTeams
    );
    s.purse.check_in(&id, &s.team(1));
    let read_by_organiser = s.purse.list_hash(&id);
    s.purse.check_in(&id, &s.team(2));
    refuses!(
        s.purse.try_start(&id, &read_by_organiser),
        Error::ListChanged
    );
    refuses!(
        s.purse
            .try_start(&id, &BytesN::from_array(&s.env, &[0; 32])),
        Error::ListChanged
    );
    s.purse.start(&id, &s.purse.list_hash(&id));
    assert_eq!(s.env.auths()[0].0, s.organiser);
    assert_eq!(s.state(id), State::Started);
}

#[test]
fn start_is_refused_once_the_result_is_due() {
    let s = setup();
    let (id, _) = s.open_with(s.details(), 2);
    s.at(NOW + 7 * DAY);
    refuses!(
        s.purse.try_start(&id, &s.purse.list_hash(&id)),
        Error::StartTooLate
    );
    s.purse.cancel(&id);
    assert_eq!(s.xlm.balance(&s.organiser), START_BALANCE);
}

#[test]
fn list_is_final_after_start() {
    let s = setup();
    let (id, _) = s.started();
    refuses!(s.purse.try_check_in(&id, &s.team(9)), Error::AlreadyStarted);
    refuses!(
        s.purse.try_start(&id, &s.purse.list_hash(&id)),
        Error::AlreadyStarted
    );
    assert_eq!(s.purse.teams(&id).len(), 4);
}

// Rule 4: cancel

#[test]
fn cancel_works_only_before_start() {
    let s = setup();
    let (id, _) = s.open_with(s.details(), 3);
    s.purse.cancel(&id);
    assert_eq!(s.env.auths()[0].0, s.organiser);
    assert_eq!(s.state(id), State::Cancelled);
    assert_eq!(s.xlm.balance(&s.organiser), START_BALANCE);
    refuses!(s.purse.try_cancel(&id), Error::Finished);
    refuses!(s.purse.try_check_in(&id, &s.team(9)), Error::Finished);

    let (id, _) = s.posted();
    refuses!(s.purse.try_cancel(&id), Error::AlreadyStarted);
    assert_eq!(s.locked(), 100 * XLM);
}

// Rule 5: post the result

#[test]
fn only_the_referee_posts() {
    let s = setup();
    let (id, captains) = s.started();
    for other in [&captains[2], &s.organiser, &Address::generate(&s.env)] {
        refuses!(
            s.purse.try_post_result(&id, other, &2, &0, &false),
            Error::NotReferee
        );
    }
    refuses!(
        s.purse.try_post_result(&id, &s.referee, &1, &1, &false),
        Error::BadPlacing
    );
    refuses!(
        s.purse.try_post_result(&id, &s.referee, &0, &4, &false),
        Error::BadPlacing
    );
    s.purse.post_result(&id, &s.referee, &0, &1, &false);
    assert_eq!(s.env.auths()[0].0, s.referee);
    refuses!(
        s.purse.try_post_result(&id, &s.referee, &1, &0, &false),
        Error::ResultAlreadyPosted
    );

    let (open, _) = s.open_with(s.details(), 2);
    refuses!(
        s.purse.try_post_result(&open, &s.referee, &0, &1, &false),
        Error::NotStarted
    );
}

// Rule 6: sign

#[test]
fn three_signatures_pay_at_once() {
    let s = setup();
    let (id, captains) = s.posted();
    s.purse.sign(&id, &captains[1], &0, &1);
    assert_eq!(s.env.auths()[0].0, captains[1]);
    s.purse.sign(&id, &captains[0], &0, &1);
    s.assert_paid(id, &captains[0], &captains[1]);
    refuses!(s.purse.try_settle(&id), Error::Finished);
    refuses!(s.purse.try_sign(&id, &captains[0], &0, &1), Error::Finished);
}

#[test]
fn one_captain_is_not_enough() {
    let s = setup();
    let (id, captains) = s.posted();
    s.purse.sign(&id, &captains[0], &0, &1);
    refuses!(
        s.purse.try_sign(&id, &captains[0], &0, &1),
        Error::AlreadySigned
    );
    assert_eq!(s.state(id), State::Posted);
    assert_eq!(s.locked(), 100 * XLM);
}

#[test]
fn losers_cannot_sign() {
    let s = setup();
    let (id, captains) = s.posted();
    for other in [&captains[2], &captains[3], &s.organiser, &s.referee] {
        refuses!(s.purse.try_sign(&id, other, &0, &1), Error::NotFinalist);
    }
    assert_eq!(s.locked(), 100 * XLM);
}

#[test]
fn a_signature_names_the_result() {
    let s = setup();
    let (id, captains) = s.started();
    refuses!(
        s.purse.try_sign(&id, &captains[0], &0, &1),
        Error::NothingToSign
    );
    s.purse.post_result(&id, &s.referee, &1, &0, &false);
    refuses!(
        s.purse.try_sign(&id, &captains[0], &0, &1),
        Error::ResultChanged
    );
    assert!(!s.purse.get(&id).second_signed);
}

// Rule 7: settle

#[test]
fn silence_pays_after_the_period() {
    let s = setup();
    let (id, captains) = s.posted();
    s.at(NOW + HOUR - 1);
    refuses!(s.purse.try_settle(&id), Error::NotYet);
    s.at(NOW + HOUR);
    refuses!(
        s.purse.try_object(&id, &captains[2], &Decision::Result),
        Error::ObjectionClosed
    );
    s.purse.settle(&id);
    assert!(s.env.auths().is_empty());
    s.assert_paid(id, &captains[0], &captains[1]);
}

// Rule 8: object

#[test]
fn objection_freezes_then_second_post_is_final() {
    let s = setup();
    let (id, captains) = s.posted();
    s.purse.sign(&id, &captains[0], &0, &1);
    s.at(NOW + HOUR - 1);
    s.purse.object(&id, &captains[2], &Decision::Result);
    assert_eq!(s.env.auths()[0].0, captains[2]);
    assert_eq!(s.state(id), State::Frozen);

    s.at(NOW + 90 * DAY);
    refuses!(s.purse.try_settle(&id), Error::NothingToSettle);
    refuses!(s.purse.try_refund(&id), Error::ResultAlreadyPosted);
    refuses!(
        s.purse.try_sign(&id, &captains[1], &0, &1),
        Error::NothingToSign
    );
    refuses!(
        s.purse.try_object(&id, &captains[3], &Decision::Result),
        Error::NothingToObject
    );

    refuses!(
        s.purse.try_post_result(&id, &s.referee, &2, &0, &false),
        Error::RulingNeeded
    );
    s.purse.post_result(&id, &s.referee, &2, &0, &true);
    s.assert_paid(id, &captains[2], &captains[0]);
    refuses!(
        s.purse.try_object(&id, &captains[3], &Decision::Result),
        Error::Finished
    );
}

#[test]
fn the_organiser_can_object_to_a_result() {
    let s = setup();
    let (id, _) = s.posted();
    s.purse.object(&id, &s.organiser, &Decision::Result);
    assert_eq!(s.state(id), State::Frozen);
}

#[test]
fn strangers_cannot_object() {
    let s = setup();
    let (id, _) = s.posted();
    for other in [&s.referee, &Address::generate(&s.env)] {
        refuses!(
            s.purse.try_object(&id, other, &Decision::Result),
            Error::CannotObject
        );
    }
    assert_eq!(s.state(id), State::Posted);
}

// Rule 9: refund

fn refund_asked(s: &Setup, objection_secs: u64) -> (u32, StdVec<Address>) {
    let mut details = s.details();
    details.objection_secs = objection_secs;
    let (id, captains) = s.started_with(details, 4);
    s.at(NOW + 7 * DAY);
    s.purse.refund(&id);
    (id, captains)
}

#[test]
fn refund_waits_a_day_even_with_a_short_period() {
    let s = setup();
    let mut details = s.details();
    details.objection_secs = 60;
    let (id, _) = s.started_with(details, 4);
    s.at(NOW + 7 * DAY - 1);
    refuses!(s.purse.try_refund(&id), Error::RefundTooEarly);
    s.at(NOW + 7 * DAY);
    s.purse.refund(&id);
    assert_eq!(s.env.auths()[0].0, s.organiser);
    refuses!(s.purse.try_refund(&id), Error::RefundAlreadyAsked);
    s.at(NOW + 7 * DAY + 60);
    refuses!(s.purse.try_settle(&id), Error::NotYet);
    s.at(NOW + 8 * DAY);
    s.purse.settle(&id);
    assert_eq!(s.state(id), State::Refunded);
    assert_eq!(s.xlm.balance(&s.organiser), START_BALANCE);
    assert_eq!(s.locked(), 0);
}

#[test]
fn refund_waits_for_a_longer_objection_period() {
    let s = setup();
    let (id, _) = refund_asked(&s, 3 * DAY);
    s.at(NOW + 10 * DAY - 1);
    refuses!(s.purse.try_settle(&id), Error::NotYet);
    s.at(NOW + 10 * DAY);
    s.purse.settle(&id);
    assert_eq!(s.state(id), State::Refunded);
}

#[test]
fn one_objection_ends_refunds() {
    let s = setup();
    let (id, captains) = refund_asked(&s, HOUR);
    refuses!(
        s.purse.try_object(&id, &s.organiser, &Decision::Refund),
        Error::CannotObject
    );
    s.purse.object(&id, &captains[3], &Decision::Refund);
    assert_eq!(s.state(id), State::Started);
    s.at(NOW + 30 * DAY);
    refuses!(s.purse.try_refund(&id), Error::RefundsEnded);
    refuses!(s.purse.try_settle(&id), Error::NothingToSettle);
    assert_eq!(s.locked(), 100 * XLM);
}

#[test]
fn result_replaces_a_waiting_refund() {
    let s = setup();
    let (id, captains) = refund_asked(&s, HOUR);
    s.at(NOW + 7 * DAY + 10);
    s.purse.post_result(&id, &s.referee, &0, &1, &false);
    assert_eq!(s.state(id), State::Posted);
    assert_eq!(s.purse.get(&id).settles_at, NOW + 7 * DAY + 10 + HOUR);
    s.at(NOW + 7 * DAY + 10 + HOUR);
    s.purse.settle(&id);
    s.assert_paid(id, &captains[0], &captains[1]);
}

#[test]
fn result_after_blocked_refund_can_be_objected_to() {
    let s = setup();
    let (id, captains) = refund_asked(&s, HOUR);
    s.purse.object(&id, &captains[3], &Decision::Refund);
    s.purse.post_result(&id, &s.referee, &0, &1, &false);
    assert_eq!(s.state(id), State::Posted);
    s.purse.object(&id, &captains[2], &Decision::Result);
    assert_eq!(s.state(id), State::Frozen);
}

#[test]
fn result_can_replace_a_refund_until_it_is_completed() {
    let s = setup();
    let (id, _) = refund_asked(&s, HOUR);
    s.at(NOW + 9 * DAY);
    s.purse.post_result(&id, &s.referee, &0, &1, &false);
    assert_eq!(s.state(id), State::Posted);
    s.at(NOW + 9 * DAY + HOUR);
    s.purse.settle(&id);
    assert_eq!(s.state(id), State::Paid);
}

// Signatures mean one thing only

#[test]
fn a_repeated_first_post_is_not_a_ruling() {
    let s = setup();
    let (id, captains) = s.started();
    refuses!(
        s.purse.try_post_result(&id, &s.referee, &0, &1, &true),
        Error::NothingToRule
    );
    s.purse.post_result(&id, &s.referee, &0, &1, &false);
    s.purse.object(&id, &captains[2], &Decision::Result);
    refuses!(
        s.purse.try_post_result(&id, &s.referee, &0, &1, &false),
        Error::RulingNeeded
    );
    assert_eq!(s.state(id), State::Frozen);
    assert_eq!(s.locked(), 100 * XLM);
}

#[test]
fn an_objection_names_what_it_is_against() {
    let s = setup();
    let (id, captains) = refund_asked(&s, HOUR);
    refuses!(
        s.purse.try_object(&id, &captains[2], &Decision::Result),
        Error::DecisionChanged
    );
    s.purse.post_result(&id, &s.referee, &0, &1, &false);
    refuses!(
        s.purse.try_object(&id, &captains[2], &Decision::Refund),
        Error::DecisionChanged
    );
    assert_eq!(s.state(id), State::Posted);
}

// Nothing more can happen once the money has gone

#[test]
fn a_finished_tournament_stays_finished() {
    let s = setup();
    let paid = {
        let (id, captains) = s.posted();
        s.purse.sign(&id, &captains[0], &0, &1);
        s.purse.sign(&id, &captains[1], &0, &1);
        (id, captains)
    };
    let cancelled = s.open_with(s.details(), 2);
    s.purse.cancel(&cancelled.0);
    let refunded = refund_asked(&s, HOUR);
    s.at(NOW + 8 * DAY);
    s.purse.settle(&refunded.0);
    // Another tournament's money is still in the contract, and must stay there.
    s.at(NOW);
    s.started();

    s.at(NOW + 20 * DAY);
    for (id, captains) in [paid, cancelled, refunded] {
        let hash = s.purse.list_hash(&id);
        for is_ruling in [false, true] {
            refuses!(
                s.purse.try_post_result(&id, &s.referee, &0, &1, &is_ruling),
                Error::Finished
            );
        }
        refuses!(s.purse.try_refund(&id), Error::Finished);
        refuses!(s.purse.try_settle(&id), Error::Finished);
        refuses!(s.purse.try_cancel(&id), Error::Finished);
        refuses!(s.purse.try_start(&id, &hash), Error::Finished);
        refuses!(s.purse.try_sign(&id, &captains[0], &0, &1), Error::Finished);
        for against in [Decision::Result, Decision::Refund] {
            refuses!(
                s.purse.try_object(&id, &captains[0], &against),
                Error::Finished
            );
        }
        refuses!(s.purse.try_check_in(&id, &s.team(9)), Error::Finished);
    }
    assert_eq!(s.locked(), 100 * XLM);
}

// A winner whose account refuses money

#[test]
fn one_blocked_account_cannot_hold_up_the_other_winner() {
    for blocked in [0, 1] {
        let s = setup();
        let (id, captains) = s.posted();
        let shares = [70 * XLM, 30 * XLM];
        s.bank.set_authorized(&captains[blocked], &false);
        s.purse.sign(&id, &captains[0], &0, &1);
        s.purse.sign(&id, &captains[1], &0, &1);
        assert_eq!(s.state(id), State::PaymentDue);
        assert_eq!(s.xlm.balance(&captains[1 - blocked]), shares[1 - blocked]);
        assert_eq!(s.locked(), shares[blocked]);

        // The money can't go anywhere else in the meantime.
        s.at(NOW + 30 * DAY);
        refuses!(s.purse.try_settle(&id), Error::PaymentRefused);
        refuses!(s.purse.try_refund(&id), Error::ResultAlreadyPosted);
        refuses!(s.purse.try_cancel(&id), Error::AlreadyStarted);
        refuses!(
            s.purse.try_post_result(&id, &s.referee, &2, &3, &true),
            Error::ResultAlreadyPosted
        );
        refuses!(
            s.purse.try_object(&id, &captains[2], &Decision::Result),
            Error::NothingToObject
        );
        assert_eq!(s.locked(), shares[blocked]);

        s.bank.set_authorized(&captains[blocked], &true);
        s.purse.settle(&id);
        s.assert_paid(id, &captains[0], &captains[1]);
        refuses!(s.purse.try_settle(&id), Error::Finished);
    }
}

#[test]
fn two_blocked_accounts_are_paid_one_at_a_time() {
    let s = setup();
    let (id, captains) = s.posted();
    s.bank.set_authorized(&captains[0], &false);
    s.bank.set_authorized(&captains[1], &false);
    s.at(NOW + HOUR);
    s.purse.settle(&id);
    assert_eq!(s.state(id), State::PaymentDue);
    assert_eq!(s.locked(), 100 * XLM);
    s.bank.set_authorized(&captains[1], &true);
    s.purse.settle(&id);
    assert_eq!(s.state(id), State::PaymentDue);
    assert_eq!(s.locked(), 70 * XLM);
    s.bank.set_authorized(&captains[0], &true);
    s.purse.settle(&id);
    s.assert_paid(id, &captains[0], &captains[1]);
}

// Records

#[test]
fn a_payout_is_announced() {
    let s = setup();
    let (id, captains) = s.posted();
    s.at(NOW + HOUR);
    s.purse.settle(&id);
    let paid = |to: &Address, amount| {
        PaidOut {
            id,
            to: to.clone(),
            amount,
        }
        .to_xdr(&s.env, &s.purse.address)
    };
    assert_eq!(
        s.env.events().all().filter_by_contract(&s.purse.address),
        std::vec![paid(&captains[0], 70 * XLM), paid(&captains[1], 30 * XLM)]
    );
}

#[test]
fn every_change_renews_the_records() {
    let s = setup();
    let (id, captains) = s.posted();
    let lifetimes = || {
        s.env.as_contract(&s.purse.address, || {
            let storage = s.env.storage();
            [
                storage.persistent().get_ttl(&Key::Tournament(id)),
                storage.persistent().get_ttl(&Key::Teams(id)),
                storage.instance().get_ttl(),
            ]
        })
    };
    let longest = s
        .env
        .as_contract(&s.purse.address, || s.env.storage().max_ttl());
    assert_eq!(lifetimes(), [longest; 3]);
    let later = s.env.ledger().sequence() + 2 * LEDGERS_PER_DAY;
    s.env.ledger().set_sequence_number(later);
    assert!(lifetimes().iter().all(|left| *left < longest));
    s.purse.sign(&id, &captains[0], &0, &1);
    assert_eq!(lifetimes(), [longest; 3]);
}

// Money

#[test]
fn winner_takes_all() {
    let s = setup();
    let mut details = s.details();
    details.first_bps = 10_000;
    details.amount = 10 * XLM;
    let (id, captains) = s.started_with(details, 2);
    s.purse.post_result(&id, &s.referee, &1, &0, &false);
    s.purse.sign(&id, &captains[0], &1, &0);
    s.purse.sign(&id, &captains[1], &1, &0);
    assert_eq!(s.xlm.balance(&captains[1]), 10 * XLM);
    assert_eq!(s.xlm.balance(&captains[0]), 0);
    assert_eq!(s.locked(), 0);
}

/// Small repeatable generator, so a failure can be reproduced.
fn next(seed: &mut u64) -> u64 {
    *seed = seed.wrapping_mul(6_364_136_223_846_793_005).wrapping_add(1);
    *seed >> 33
}

#[test]
fn money_always_adds_up() {
    let mut seed = 2026;
    for _ in 0..300 {
        let amount = 20 * XLM + (next(&mut seed) as i128) * 7 + 1;
        let bps = 5_000 + (next(&mut seed) % 5_001) as u32;
        let (first, second) = shares(amount, bps);
        assert_eq!(first + second, amount);
        assert_eq!(second, amount * (10_000 - bps) as i128 / 10_000);
        assert!(first >= second);
    }

    let s = setup();
    for _ in 0..4 {
        s.at(NOW);
        let mut details = s.details();
        details.amount = 100 * XLM + (next(&mut seed) % 999_999_937) as i128;
        details.first_bps = 5_000 + (next(&mut seed) % 3_000) as u32;
        let amount = details.amount;
        let (id, captains) = s.started_with(details, 2);
        s.purse.post_result(&id, &s.referee, &0, &1, &false);
        s.at(NOW + HOUR);
        s.purse.settle(&id);
        let paid: i128 = captains.iter().map(|c| s.xlm.balance(c)).sum();
        assert_eq!(paid, amount);
        assert_eq!(s.locked(), 0);
    }
}

#[test]
fn tournaments_do_not_share_money() {
    let s = setup();
    let (first, captains) = s.posted();
    let mut details = s.details();
    details.amount = 500 * XLM;
    let (second, _) = s.started_with(details, 2);
    s.purse.sign(&first, &captains[0], &0, &1);
    s.purse.sign(&first, &captains[1], &0, &1);
    assert_eq!(s.locked(), 500 * XLM);
    assert_eq!(s.state(second), State::Started);
}
