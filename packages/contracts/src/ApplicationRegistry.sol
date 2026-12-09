// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {AccessControl} from "@openzeppelin/contracts/access/AccessControl.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/**
 * @title ApplicationRegistry
 * @notice Visa application lifecycle anchored by per-page commitments.
 *
 * The applicant pays the fee, then commits to each of the five form pages
 * with `keccak256(pageJson || salt)`, as produced by the agent package's
 * `commitApplicationPages`. Page contents never go on-chain. An authority who is given
 * a page and its salt off-chain checks it with {verifyPageReveal}.
 *
 * Lifecycle:
 *
 *   Pending --finalize--> Submitted --startReview--> UnderReview --decide--> Approved | Rejected
 *      \______________________\____ cancel ____> Cancelled
 */
contract ApplicationRegistry is AccessControl, ReentrancyGuard {
    /// @notice Role allowed to review and decide applications.
    bytes32 public constant AUTHORITY_ROLE = keccak256("AUTHORITY_ROLE");

    /// @notice Number of form pages in an application.
    uint8 public constant PAGE_COUNT = 5;

    enum Status {
        Pending,
        Submitted,
        UnderReview,
        Approved,
        Rejected,
        Cancelled
    }

    struct Application {
        address applicant;
        Status status;
        uint64 createdAt;
        uint64 submittedAt;
        uint64 decidedAt;
        uint256 feePaid;
        bytes32[PAGE_COUNT] pageCommitments;
    }

    /// @notice Fee, in wei, required to create an application.
    uint256 public applicationFee;

    /// @notice Total number of applications created.
    uint256 public applicationCount;

    mapping(bytes32 applicationId => Application) private _applications;
    mapping(address applicant => bytes32[] applicationIds) private _applicantApplications;

    event ApplicationCreated(bytes32 indexed applicationId, address indexed applicant, uint256 fee);
    event PageCommitted(bytes32 indexed applicationId, uint8 indexed page, bytes32 commitment);
    event StatusChanged(bytes32 indexed applicationId, Status status);
    event ApplicationFeeUpdated(uint256 fee);
    event FeesWithdrawn(address indexed to, uint256 amount);

    error ApplicationExists(bytes32 applicationId);
    error ApplicationNotFound(bytes32 applicationId);
    error IncorrectFee(uint256 expected, uint256 received);
    error NotApplicant(bytes32 applicationId);
    error InvalidStatus(bytes32 applicationId, Status current);
    error InvalidPage(uint8 page);
    error EmptyCommitment();
    error MissingPageCommitment(bytes32 applicationId, uint8 page);
    error InsufficientBalance(uint256 requested, uint256 available);
    error TransferFailed();

    constructor(address admin, uint256 fee) {
        _grantRole(DEFAULT_ADMIN_ROLE, admin);
        applicationFee = fee;
        emit ApplicationFeeUpdated(fee);
    }

    // ---------------------------------------------------------------------
    // Applicant
    // ---------------------------------------------------------------------

    /**
     * @notice Creates an application. `msg.value` must equal {applicationFee}.
     * @param applicationId The application UUID, left-padded to 32 bytes.
     */
    function createApplication(bytes32 applicationId) external payable {
        if (_applications[applicationId].applicant != address(0)) {
            revert ApplicationExists(applicationId);
        }
        if (msg.value != applicationFee) revert IncorrectFee(applicationFee, msg.value);

        Application storage app = _applications[applicationId];
        app.applicant = msg.sender;
        app.status = Status.Pending;
        app.createdAt = uint64(block.timestamp);
        app.feePaid = msg.value;

        _applicantApplications[msg.sender].push(applicationId);
        applicationCount++;

        emit ApplicationCreated(applicationId, msg.sender, msg.value);
    }

    /**
     * @notice Sets the commitment for one page (1-based). Can be replaced while pending.
     */
    function submitPageCommitment(bytes32 applicationId, uint8 page, bytes32 commitment) external {
        Application storage app = _pendingApplicationOf(applicationId);
        _setPage(app, applicationId, page, commitment);
    }

    /// @notice Sets the commitments for all pages at once.
    function submitPageCommitments(
        bytes32 applicationId,
        bytes32[PAGE_COUNT] calldata commitments
    ) external {
        Application storage app = _pendingApplicationOf(applicationId);
        for (uint8 i = 0; i < PAGE_COUNT; i++) {
            _setPage(app, applicationId, i + 1, commitments[i]);
        }
    }

    /// @notice Locks the page commitments and submits the application for review.
    function finalizeApplication(bytes32 applicationId) external {
        Application storage app = _pendingApplicationOf(applicationId);
        for (uint8 i = 0; i < PAGE_COUNT; i++) {
            if (app.pageCommitments[i] == bytes32(0)) {
                revert MissingPageCommitment(applicationId, i + 1);
            }
        }
        app.submittedAt = uint64(block.timestamp);
        _setStatus(app, applicationId, Status.Submitted);
    }

    /// @notice Withdraws an application that has not entered review. The fee is not refunded.
    function cancelApplication(bytes32 applicationId) external {
        Application storage app = _existing(applicationId);
        if (app.applicant != msg.sender) revert NotApplicant(applicationId);
        if (app.status != Status.Pending && app.status != Status.Submitted) {
            revert InvalidStatus(applicationId, app.status);
        }
        _setStatus(app, applicationId, Status.Cancelled);
    }

    // ---------------------------------------------------------------------
    // Authority
    // ---------------------------------------------------------------------

    /// @notice Moves a submitted application into review.
    function startReview(bytes32 applicationId) external onlyRole(AUTHORITY_ROLE) {
        Application storage app = _existing(applicationId);
        if (app.status != Status.Submitted) revert InvalidStatus(applicationId, app.status);
        _setStatus(app, applicationId, Status.UnderReview);
    }

    /// @notice Records the decision on an application under review.
    function decide(bytes32 applicationId, bool approved) external onlyRole(AUTHORITY_ROLE) {
        Application storage app = _existing(applicationId);
        if (app.status != Status.UnderReview) revert InvalidStatus(applicationId, app.status);
        app.decidedAt = uint64(block.timestamp);
        _setStatus(app, applicationId, approved ? Status.Approved : Status.Rejected);
    }

    // ---------------------------------------------------------------------
    // Admin
    // ---------------------------------------------------------------------

    /// @notice Updates the fee for new applications.
    function setApplicationFee(uint256 fee) external onlyRole(DEFAULT_ADMIN_ROLE) {
        applicationFee = fee;
        emit ApplicationFeeUpdated(fee);
    }

    /// @notice Sends collected fees to `to`.
    function withdrawFees(
        address payable to,
        uint256 amount
    ) external onlyRole(DEFAULT_ADMIN_ROLE) nonReentrant {
        if (amount > address(this).balance) {
            revert InsufficientBalance(amount, address(this).balance);
        }
        (bool ok, ) = to.call{value: amount}("");
        if (!ok) revert TransferFailed();
        emit FeesWithdrawn(to, amount);
    }

    // ---------------------------------------------------------------------
    // Views
    // ---------------------------------------------------------------------

    /**
     * @notice Checks a page opening `(data, salt)` against the stored commitment.
     * @param data The page contents (canonical JSON, UTF-8).
     */
    function verifyPageReveal(
        bytes32 applicationId,
        uint8 page,
        bytes calldata data,
        bytes32 salt
    ) external view returns (bool) {
        if (page == 0 || page > PAGE_COUNT) revert InvalidPage(page);
        bytes32 commitment = _applications[applicationId].pageCommitments[page - 1];
        return commitment != bytes32(0) && keccak256(abi.encodePacked(data, salt)) == commitment;
    }

    function getApplication(bytes32 applicationId) external view returns (Application memory) {
        return _existing(applicationId);
    }

    function getApplicantApplications(address applicant) external view returns (bytes32[] memory) {
        return _applicantApplications[applicant];
    }

    // ---------------------------------------------------------------------
    // Internal
    // ---------------------------------------------------------------------

    function _existing(bytes32 applicationId) private view returns (Application storage app) {
        app = _applications[applicationId];
        if (app.applicant == address(0)) revert ApplicationNotFound(applicationId);
    }

    function _pendingApplicationOf(
        bytes32 applicationId
    ) private view returns (Application storage app) {
        app = _existing(applicationId);
        if (app.applicant != msg.sender) revert NotApplicant(applicationId);
        if (app.status != Status.Pending) revert InvalidStatus(applicationId, app.status);
    }

    function _setPage(
        Application storage app,
        bytes32 applicationId,
        uint8 page,
        bytes32 commitment
    ) private {
        if (page == 0 || page > PAGE_COUNT) revert InvalidPage(page);
        if (commitment == bytes32(0)) revert EmptyCommitment();
        app.pageCommitments[page - 1] = commitment;
        emit PageCommitted(applicationId, page, commitment);
    }

    function _setStatus(Application storage app, bytes32 applicationId, Status status) private {
        app.status = status;
        emit StatusChanged(applicationId, status);
    }
}
