//! Single-flight: concurrent callers with the same key share one run of the work.

use std::{
    collections::HashMap,
    future::Future,
    hash::Hash,
    sync::{Arc, Mutex},
};
use tokio::sync::watch;

pub struct Flights<K, T> {
    running: Mutex<HashMap<K, watch::Receiver<Option<T>>>>,
}

impl<K, T> Flights<K, T>
where
    K: Hash + Eq + Clone + Send + Sync + 'static,
    T: Clone + Send + Sync + 'static,
{
    pub fn new() -> Arc<Self> {
        Arc::new(Self {
            running: Mutex::new(HashMap::new()),
        })
    }

    /// Runs `work` unless another caller is already running it for `key`, then
    /// returns the shared result. The work runs in its own task, so a caller that
    /// goes away neither cancels it for the others nor loses its side effects.
    ///
    /// A task that dies (a panic) closes its channel without a result and its
    /// entry is already gone, so a waiter retries once with a fresh run. `None`
    /// means both runs died.
    pub async fn run<W, Fut>(self: &Arc<Self>, key: K, work: W) -> Option<T>
    where
        W: Fn() -> Fut,
        Fut: Future<Output = T> + Send + 'static,
    {
        for _ in 0..2 {
            let mut flight = {
                let mut running = self.running.lock().expect("flights lock");
                match running.get(&key) {
                    Some(rx) => rx.clone(),
                    None => {
                        let (tx, rx) = watch::channel(None);
                        running.insert(key.clone(), rx.clone());
                        let (flights, key, fut) = (self.clone(), key.clone(), work());
                        tokio::spawn(async move {
                            // Drops before `tx` on a panic, so waiters never see a stale entry.
                            let entry = Entry {
                                flights: &flights,
                                key: &key,
                            };
                            let result = fut.await;
                            drop(entry);
                            tx.send_replace(Some(result));
                        });
                        rx
                    }
                }
            };
            if let Ok(done) = flight.wait_for(Option::is_some).await {
                return done.clone();
            }
        }
        None
    }

    #[cfg(test)]
    pub fn is_idle(&self) -> bool {
        self.running.lock().unwrap().is_empty()
    }
}

/// Removes a key's entry however the task exits.
struct Entry<'a, K: Hash + Eq, T> {
    flights: &'a Flights<K, T>,
    key: &'a K,
}

impl<K: Hash + Eq, T> Drop for Entry<'_, K, T> {
    fn drop(&mut self) {
        // Not `expect`: a poisoned lock must not turn an unwind into an abort.
        let mut running = self
            .flights
            .running
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        running.remove(self.key);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// A task that panics must not leave its key stuck: callers get `None`, not a hang.
    #[tokio::test]
    async fn a_panicking_run_leaves_no_entry() {
        let flights = Flights::<u8, u8>::new();
        for _ in 0..2 {
            let out = flights.run(1, || async { panic!("boom") }).await;
            assert_eq!(out, None);
            assert!(flights.is_idle());
        }
        assert_eq!(flights.run(1, || async { 7 }).await, Some(7));
    }
}
